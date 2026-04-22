import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AnalysisService } from '../analysis/analysis.service';
import { StylometryService } from '../analysis/stylometry.service';

// ─────────────────────────────────────────────
// TIPOS PÚBLICOS
// ─────────────────────────────────────────────

export type DocumentMetric = {
  documentId: number;
  title: string;
  processingTimeMs: number;
  overallSimilarity: number;
  consistencyScore: number;
  anomaliesDetected: number;
  sourcesFound: number;
  semanticServiceStatus: 'ok' | 'degraded';
};

export type PrecisionRecallMetrics = {
  /** Umbral usado para considerar un documento como "similar" */
  similarityThreshold: number;
  /** Documentos marcados como similares por el sistema */
  detectedAsSimilar: number;
  /** Total de documentos analizados */
  totalDocuments: number;
  /** Pares de documentos con alta similitud encontrados */
  highSimilarityPairs: number;
  /** Precisión del sistema (0-100) */
  precision: number;
  /** Recall del sistema (0-100) */
  recall: number;
  /** F1 Score — balance entre precisión y recall (0-100) */
  f1Score: number;
};

export type StylometryMetrics = {
  /** Total de documentos con análisis estilométrico */
  totalAnalyzed: number;
  /** Documentos con al menos una anomalía detectada */
  withAnomalies: number;
  /** Tasa de detección de anomalías (0-100) */
  anomalyDetectionRate: number;
  /** Promedio de consistencia interna entre todos los documentos */
  avgConsistencyScore: number;
  /** Pares de documentos con alta similitud de autoría */
  highAuthorshipMatches: number;
};

export type PerformanceMetrics = {
  /** Tiempo promedio de análisis por documento (ms) */
  avgProcessingTimeMs: number;
  /** Tiempo mínimo registrado (ms) */
  minProcessingTimeMs: number;
  /** Tiempo máximo registrado (ms) */
  maxProcessingTimeMs: number;
  /** Total de documentos procesados */
  totalDocumentsProcessed: number;
  /** Documentos donde el servicio IA estuvo degradado */
  degradedServiceCount: number;
};

export type EvaluationReport = {
  generatedAt: string;
  totalDocumentsInDB: number;
  precisionRecall: PrecisionRecallMetrics;
  stylometry: StylometryMetrics;
  performance: PerformanceMetrics;
  perDocument: DocumentMetric[];
  summary: string;
};

// ─────────────────────────────────────────────
// SERVICIO
// ─────────────────────────────────────────────

@Injectable()
export class EvaluationService {
  private readonly logger = new Logger(EvaluationService.name);

  // Umbral a partir del cual se considera que dos documentos son similares
  private readonly SIMILARITY_THRESHOLD = 40;

  // Umbral de autoría alta
  private readonly AUTHORSHIP_THRESHOLD = 70;

  constructor(
    private readonly prisma: PrismaService,
    private readonly analysisService: AnalysisService,
    private readonly stylometryService: StylometryService,
  ) {}

  // ── MÉTODO PRINCIPAL ──────────────────────

  async generateReport(): Promise<EvaluationReport> {
    this.logger.log('Iniciando generación de reporte de evaluación...');

    const documents = await this.prisma.document.findMany();

    if (documents.length === 0) {
      return this.emptyReport();
    }

    const perDocument: DocumentMetric[] = [];

    // Analizar cada documento y recolectar métricas
    for (const doc of documents) {
      try {
        this.logger.log(`Analizando documento ${doc.id}: ${doc.title}`);
        const startTime = Date.now();

        const result = await this.analysisService.analyzeDocument(doc.id);
        const processingTimeMs = Date.now() - startTime;

        perDocument.push({
          documentId: doc.id,
          title: doc.title,
          processingTimeMs,
          overallSimilarity: result.overallSimilarity,
          consistencyScore: result.stylometry.consistencyScore,
          anomaliesDetected: result.stylometry.anomalies.length,
          sourcesFound: result.summary.length,
          semanticServiceStatus: result.semanticServiceStatus,
        });

      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        this.logger.warn(`Error analizando documento ${doc.id}: ${msg}`);
      }
    }

    // Calcular métricas agregadas
    const precisionRecall = this.calculatePrecisionRecall(perDocument);
    const stylometry = this.calculateStylometryMetrics(perDocument, documents);
    const performance = this.calculatePerformanceMetrics(perDocument);
    const summary = this.buildSummary(precisionRecall, stylometry, performance);

    this.logger.log('Reporte de evaluación generado exitosamente.');

    return {
      generatedAt: new Date().toISOString(),
      totalDocumentsInDB: documents.length,
      precisionRecall,
      stylometry,
      performance,
      perDocument,
      summary,
    };
  }

  // ── MÉTRICAS DE PRECISIÓN Y RECALL ────────

  private calculatePrecisionRecall(
    metrics: DocumentMetric[],
  ): PrecisionRecallMetrics {
    const totalDocuments = metrics.length;

    // Documentos que el sistema marcó como similares a alguna fuente
    const detectedAsSimilar = metrics.filter(
      (m) => m.overallSimilarity >= this.SIMILARITY_THRESHOLD,
    ).length;

    // Pares con alta similitud (similitud >= umbral entre cualquier par)
    const highSimilarityPairs = metrics.filter(
      (m) => m.overallSimilarity >= this.SIMILARITY_THRESHOLD && m.sourcesFound > 0,
    ).length;

    // Precisión: de los detectados como similares, ¿cuántos tienen fuentes reales?
    const precision = detectedAsSimilar > 0
      ? (highSimilarityPairs / detectedAsSimilar) * 100
      : 0;

    // Recall: de todos los documentos, ¿cuántos similares encontró?
    const recall = totalDocuments > 0
      ? (highSimilarityPairs / totalDocuments) * 100
      : 0;

    // F1: media armónica de precisión y recall
    const f1Score = precision + recall > 0
      ? (2 * precision * recall) / (precision + recall)
      : 0;

    return {
      similarityThreshold: this.SIMILARITY_THRESHOLD,
      detectedAsSimilar,
      totalDocuments,
      highSimilarityPairs,
      precision: this.round(precision),
      recall: this.round(recall),
      f1Score: this.round(f1Score),
    };
  }

  // ── MÉTRICAS DE ESTILOMETRÍA ──────────────

  private calculateStylometryMetrics(
    metrics: DocumentMetric[],
    documents: { id: number; title: string; content: string | null }[],
  ): StylometryMetrics {
    const totalAnalyzed = metrics.length;

    const withAnomalies = metrics.filter(
      (m) => m.anomaliesDetected > 0,
    ).length;

    const anomalyDetectionRate = totalAnalyzed > 0
      ? (withAnomalies / totalAnalyzed) * 100
      : 0;

    const avgConsistencyScore = totalAnalyzed > 0
      ? metrics.reduce((acc, m) => acc + m.consistencyScore, 0) / totalAnalyzed
      : 0;

    // Contar pares con alta similitud de autoría
    let highAuthorshipMatches = 0;
    const validDocs = documents.filter((d) => d.content && d.content.trim().length > 100);

    for (let i = 0; i < validDocs.length; i++) {
      for (let j = i + 1; j < validDocs.length; j++) {
        const profileA = this.stylometryService.extractProfile(validDocs[i].content!);
        const profileB = this.stylometryService.extractProfile(validDocs[j].content!);
        const score = this.stylometryService.compareProfiles(profileA, profileB);
        if (score >= this.AUTHORSHIP_THRESHOLD) {
          highAuthorshipMatches++;
        }
      }
    }

    return {
      totalAnalyzed,
      withAnomalies,
      anomalyDetectionRate: this.round(anomalyDetectionRate),
      avgConsistencyScore: this.round(avgConsistencyScore),
      highAuthorshipMatches,
    };
  }

  // ── MÉTRICAS DE RENDIMIENTO ───────────────

  private calculatePerformanceMetrics(
    metrics: DocumentMetric[],
  ): PerformanceMetrics {
    if (metrics.length === 0) {
      return {
        avgProcessingTimeMs: 0,
        minProcessingTimeMs: 0,
        maxProcessingTimeMs: 0,
        totalDocumentsProcessed: 0,
        degradedServiceCount: 0,
      };
    }

    const times = metrics.map((m) => m.processingTimeMs);
    const avgProcessingTimeMs = times.reduce((a, b) => a + b, 0) / times.length;
    const minProcessingTimeMs = Math.min(...times);
    const maxProcessingTimeMs = Math.max(...times);
    const degradedServiceCount = metrics.filter(
      (m) => m.semanticServiceStatus === 'degraded',
    ).length;

    return {
      avgProcessingTimeMs: this.round(avgProcessingTimeMs),
      minProcessingTimeMs,
      maxProcessingTimeMs,
      totalDocumentsProcessed: metrics.length,
      degradedServiceCount,
    };
  }

  // ── RESUMEN TEXTUAL ───────────────────────

  private buildSummary(
    pr: PrecisionRecallMetrics,
    sty: StylometryMetrics,
    perf: PerformanceMetrics,
  ): string {
    return (
      `El sistema procesó ${perf.totalDocumentsProcessed} documento(s) con un tiempo promedio de ` +
      `${perf.avgProcessingTimeMs}ms por documento. ` +
      `La precisión del sistema fue de ${pr.precision}%, el recall de ${pr.recall}% ` +
      `y el F1 Score de ${pr.f1Score}%, utilizando un umbral de similitud del ${pr.similarityThreshold}%. ` +
      `El análisis estilométrico detectó anomalías de autoría en ${sty.withAnomalies} de ${sty.totalAnalyzed} ` +
      `documento(s) (${sty.anomalyDetectionRate}%), con una consistencia interna promedio de ` +
      `${sty.avgConsistencyScore}%. Se identificaron ${sty.highAuthorshipMatches} par(es) de documentos ` +
      `con alta similitud estilométrica de autoría.`
    );
  }

  // ── REPORTE VACÍO ─────────────────────────

  private emptyReport(): EvaluationReport {
    return {
      generatedAt: new Date().toISOString(),
      totalDocumentsInDB: 0,
      precisionRecall: {
        similarityThreshold: this.SIMILARITY_THRESHOLD,
        detectedAsSimilar: 0,
        totalDocuments: 0,
        highSimilarityPairs: 0,
        precision: 0,
        recall: 0,
        f1Score: 0,
      },
      stylometry: {
        totalAnalyzed: 0,
        withAnomalies: 0,
        anomalyDetectionRate: 0,
        avgConsistencyScore: 0,
        highAuthorshipMatches: 0,
      },
      performance: {
        avgProcessingTimeMs: 0,
        minProcessingTimeMs: 0,
        maxProcessingTimeMs: 0,
        totalDocumentsProcessed: 0,
        degradedServiceCount: 0,
      },
      perDocument: [],
      summary: 'No hay documentos en la base de datos para evaluar.',
    };
  }

  private round(value: number): number {
    return Math.round(value * 100) / 100;
  }
}