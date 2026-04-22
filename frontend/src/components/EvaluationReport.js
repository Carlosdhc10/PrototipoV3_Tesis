import React, { useState } from 'react';
import { getEvaluationReport } from '../services/api';

export default function EvaluationReport() {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleGenerate = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await getEvaluationReport();
      setReport(res.data);
    } catch (err) {
      setError('No se pudo generar el reporte. Verifica que el backend esté corriendo.');
    } finally {
      setLoading(false);
    }
  };

  const getF1Color = (f1) => {
    if (f1 >= 80) return '#22c55e';
    if (f1 >= 60) return '#f59e0b';
    return '#ef4444';
  };

  const getStatusColor = (status) => {
    return status === 'ok' ? '#22c55e' : '#f59e0b';
  };

  return (
    <div className="eval-container">
      <div className="eval-header">
        <div>
          <h2 className="eval-title">Reporte de Evaluación del Sistema</h2>
          <p className="eval-subtitle">
            Métricas de precisión, recall, F1 y rendimiento — Capítulo 4 de la tesis
          </p>
        </div>
        <button
          className="eval-generate-btn"
          onClick={handleGenerate}
          disabled={loading}
          type="button"
        >
          {loading ? 'Generando...' : '⚙️ Generar Reporte'}
        </button>
      </div>

      {error && <div className="alert alert--error">{error}</div>}

      {loading && (
        <div className="eval-loading">
          <div className="eval-spinner" />
          <p>Analizando todos los documentos de la base de datos...</p>
          <p className="muted">Esto puede tomar algunos segundos.</p>
        </div>
      )}

      {report && !loading && (
        <>
          {/* Resumen textual */}
          <div className="eval-summary-card">
            <div className="eval-summary-icon">📋</div>
            <p className="eval-summary-text">{report.summary}</p>
            <p className="muted eval-generated-at">
              Generado: {new Date(report.generatedAt).toLocaleString('es-EC')}
            </p>
          </div>

          {/* Métricas principales */}
          <div className="eval-metrics-grid">
            <div className="eval-metric-card">
              <div className="eval-metric-label">Precisión</div>
              <div className="eval-metric-value" style={{ color: getF1Color(report.precisionRecall.precision) }}>
                {report.precisionRecall.precision}%
              </div>
              <div className="eval-metric-desc">
                De los detectados como similares, ¿cuántos realmente lo eran?
              </div>
            </div>
            <div className="eval-metric-card">
              <div className="eval-metric-label">Recall</div>
              <div className="eval-metric-value" style={{ color: getF1Color(report.precisionRecall.recall) }}>
                {report.precisionRecall.recall}%
              </div>
              <div className="eval-metric-desc">
                De todos los similares existentes, ¿cuántos encontró el sistema?
              </div>
            </div>
            <div className="eval-metric-card eval-metric-card--highlight">
              <div className="eval-metric-label">F1 Score</div>
              <div className="eval-metric-value" style={{ color: getF1Color(report.precisionRecall.f1Score) }}>
                {report.precisionRecall.f1Score}%
              </div>
              <div className="eval-metric-desc">
                Balance entre precisión y recall
              </div>
            </div>
            <div className="eval-metric-card">
              <div className="eval-metric-label">Umbral usado</div>
              <div className="eval-metric-value" style={{ color: '#6b7280' }}>
                {report.precisionRecall.similarityThreshold}%
              </div>
              <div className="eval-metric-desc">
                Similitud mínima para considerar coincidencia
              </div>
            </div>
          </div>

          {/* Rendimiento */}
          <div className="eval-section">
            <h3 className="eval-section-title">⚡ Rendimiento del sistema</h3>
            <div className="eval-perf-grid">
              <div className="eval-perf-item">
                <span className="eval-perf-label">Documentos procesados</span>
                <span className="eval-perf-value">{report.performance.totalDocumentsProcessed}</span>
              </div>
              <div className="eval-perf-item">
                <span className="eval-perf-label">Tiempo promedio</span>
                <span className="eval-perf-value">{(report.performance.avgProcessingTimeMs / 1000).toFixed(2)}s</span>
              </div>
              <div className="eval-perf-item">
                <span className="eval-perf-label">Tiempo mínimo</span>
                <span className="eval-perf-value">{(report.performance.minProcessingTimeMs / 1000).toFixed(2)}s</span>
              </div>
              <div className="eval-perf-item">
                <span className="eval-perf-label">Tiempo máximo</span>
                <span className="eval-perf-value">{(report.performance.maxProcessingTimeMs / 1000).toFixed(2)}s</span>
              </div>
              <div className="eval-perf-item">
                <span className="eval-perf-label">Servicio IA degradado</span>
                <span className="eval-perf-value">{report.performance.degradedServiceCount} doc(s)</span>
              </div>
            </div>
          </div>

          {/* Estilometría */}
          <div className="eval-section">
            <h3 className="eval-section-title">✍️ Métricas estilométricas</h3>
            <div className="eval-perf-grid">
              <div className="eval-perf-item">
                <span className="eval-perf-label">Documentos analizados</span>
                <span className="eval-perf-value">{report.stylometry.totalAnalyzed}</span>
              </div>
              <div className="eval-perf-item">
                <span className="eval-perf-label">Con anomalías de autoría</span>
                <span className="eval-perf-value">{report.stylometry.withAnomalies}</span>
              </div>
              <div className="eval-perf-item">
                <span className="eval-perf-label">Tasa de detección</span>
                <span className="eval-perf-value">{report.stylometry.anomalyDetectionRate}%</span>
              </div>
              <div className="eval-perf-item">
                <span className="eval-perf-label">Consistencia promedio</span>
                <span className="eval-perf-value">{report.stylometry.avgConsistencyScore}%</span>
              </div>
              <div className="eval-perf-item">
                <span className="eval-perf-label">Pares mismo autor</span>
                <span className="eval-perf-value">{report.stylometry.highAuthorshipMatches}</span>
              </div>
            </div>
          </div>

          {/* Tabla por documento */}
          <div className="eval-section">
            <h3 className="eval-section-title">📄 Resultados por documento</h3>
            <div className="eval-table-wrap">
              <table className="eval-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Título</th>
                    <th>Similitud</th>
                    <th>Consistencia</th>
                    <th>Anomalías</th>
                    <th>Fuentes</th>
                    <th>Tiempo</th>
                    <th>IA</th>
                  </tr>
                </thead>
                <tbody>
                  {report.perDocument.map((doc) => (
                    <tr key={doc.documentId}>
                      <td>{doc.documentId}</td>
                      <td>{doc.title}</td>
                      <td>
                        <span style={{
                          color: doc.overallSimilarity >= 80 ? '#ef4444'
                            : doc.overallSimilarity >= 50 ? '#f59e0b' : '#22c55e',
                          fontWeight: 700,
                        }}>
                          {doc.overallSimilarity}%
                        </span>
                      </td>
                      <td>{doc.consistencyScore}%</td>
                      <td>{doc.anomaliesDetected}</td>
                      <td>{doc.sourcesFound}</td>
                      <td>{(doc.processingTimeMs / 1000).toFixed(2)}s</td>
                      <td>
                        <span style={{ color: getStatusColor(doc.semanticServiceStatus), fontWeight: 600 }}>
                          {doc.semanticServiceStatus === 'ok' ? '✓ OK' : '⚠ Degradado'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {!report && !loading && (
        <div className="eval-empty">
          <div className="eval-empty-icon">📊</div>
          <p>Haz clic en "Generar Reporte" para obtener las métricas completas del sistema.</p>
          <p className="muted">El sistema analizará todos los documentos de la base de datos.</p>
        </div>
      )}
    </div>
  );
}