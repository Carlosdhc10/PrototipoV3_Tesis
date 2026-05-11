import React, { useMemo, useState } from 'react';
import { getEvaluationReport } from '../services/api';

/**
 * Agrega estadísticas descriptivas a partir de perDocument (sin llamadas extra al API).
 */
function buildAggregateStats(perDocument) {
  if (!perDocument?.length) return null;

  const n = perDocument.length;
  const sims = perDocument.map((d) => d.overallSimilarity);
  const sorted = [...sims].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;

  let bandLow = 0;
  let bandMid = 0;
  let bandHigh = 0;
  for (const s of sims) {
    if (s >= 80) bandHigh += 1;
    else if (s >= 50) bandMid += 1;
    else bandLow += 1;
  }

  const sum = (arr) => arr.reduce((a, b) => a + b, 0);
  const avgSim = sum(sims) / n;
  const sources = perDocument.map((d) => d.sourcesFound);
  const avgSources = sum(sources) / n;
  const totalSourcesReported = sum(sources);
  const anomalies = perDocument.map((d) => d.anomaliesDetected);
  const docsWithAnomaly = anomalies.filter((a) => a > 0).length;
  const avgAnomalies = sum(anomalies) / n;
  const consistency = perDocument.map((d) => d.consistencyScore);
  const avgConsistency = sum(consistency) / n;
  const iaOk = perDocument.filter((d) => d.semanticServiceStatus === 'ok').length;

  return {
    n,
    avgSimilarity: avgSim,
    medianSimilarity: median,
    minSimilarity: sorted[0],
    maxSimilarity: sorted[sorted.length - 1],
    bandLow,
    bandMid,
    bandHigh,
    avgSources,
    totalSourcesReported,
    docsWithAnomaly,
    avgAnomaliesPerDoc: avgAnomalies,
    avgConsistency,
    iaOkCount: iaOk,
    iaOkPct: (iaOk / n) * 100,
  };
}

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

  const aggregate = useMemo(
    () => (report?.perDocument ? buildAggregateStats(report.perDocument) : null),
    [report],
  );

  const bandPct = (count, total) =>
    total > 0 ? Math.round((count / total) * 1000) / 10 : 0;

  return (
    <div className="eval-container">
      <div className="eval-header">
        <div>
          <h2 className="eval-title">Reporte de Evaluación del Sistema</h2>
          <p className="eval-subtitle">
            Métricas agregadas del corpus, precisión / recall / F1 y rendimiento — útil para el capítulo de evaluación experimental.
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

          {/* Estadísticas descriptivas del corpus (derivadas de cada documento) */}
          {aggregate && (
            <div className="eval-section eval-section--stats">
              <h3 className="eval-section-title">📈 Estadísticas descriptivas del corpus</h3>
              <p className="eval-stats-lead">
                Resumen de cómo se distribuyen la similitud, las fuentes y la estilometría en los{' '}
                <strong>{aggregate.n}</strong> documento
                {aggregate.n !== 1 ? 's' : ''} analizados en esta corrida. Complementa las métricas F1 y el
                rendimiento con una vista tipo “estadística exploratoria” del conjunto.
              </p>

              <div className="eval-stats-grid">
                <div className="eval-stats-card">
                  <div className="eval-stats-card-title">Similitud global (por documento)</div>
                  <ul className="eval-stats-list">
                    <li>
                      <span>Media</span>
                      <strong>{aggregate.avgSimilarity.toFixed(2)}%</strong>
                    </li>
                    <li>
                      <span>Mediana</span>
                      <strong>{aggregate.medianSimilarity.toFixed(2)}%</strong>
                    </li>
                    <li>
                      <span>Mín. / Máx.</span>
                      <strong>
                        {aggregate.minSimilarity.toFixed(2)}% · {aggregate.maxSimilarity.toFixed(2)}%
                      </strong>
                    </li>
                  </ul>
                </div>

                <div className="eval-stats-card">
                  <div className="eval-stats-card-title">Distribución por nivel de alerta (similitud)</div>
                  <p className="eval-stats-hint">
                    Mismas bandas que en el analizador: bajo {'<'}50%, medio 50–79%, alto ≥80%.
                  </p>
                  <div className="eval-dist-bar" aria-hidden>
                    <div
                      className="eval-dist-seg eval-dist-seg--low"
                      style={{ flex: Math.max(aggregate.bandLow, 0.001) }}
                      title={`Bajo: ${aggregate.bandLow}`}
                    />
                    <div
                      className="eval-dist-seg eval-dist-seg--mid"
                      style={{ flex: Math.max(aggregate.bandMid, 0.001) }}
                      title={`Medio: ${aggregate.bandMid}`}
                    />
                    <div
                      className="eval-dist-seg eval-dist-seg--high"
                      style={{ flex: Math.max(aggregate.bandHigh, 0.001) }}
                      title={`Alto: ${aggregate.bandHigh}`}
                    />
                  </div>
                  <ul className="eval-dist-legend">
                    <li>
                      <span className="eval-dist-dot eval-dist-dot--low" /> Bajo: {aggregate.bandLow} (
                      {bandPct(aggregate.bandLow, aggregate.n)}%)
                    </li>
                    <li>
                      <span className="eval-dist-dot eval-dist-dot--mid" /> Medio: {aggregate.bandMid} (
                      {bandPct(aggregate.bandMid, aggregate.n)}%)
                    </li>
                    <li>
                      <span className="eval-dist-dot eval-dist-dot--high" /> Alto: {aggregate.bandHigh} (
                      {bandPct(aggregate.bandHigh, aggregate.n)}%)
                    </li>
                  </ul>
                </div>

                <div className="eval-stats-card">
                  <div className="eval-stats-card-title">Fuentes y anomalías</div>
                  <ul className="eval-stats-list">
                    <li>
                      <span>Fuentes comparadas (promedio / doc.)</span>
                      <strong>{aggregate.avgSources.toFixed(2)}</strong>
                    </li>
                    <li>
                      <span>Total referencias a fuentes (suma)</span>
                      <strong>{aggregate.totalSourcesReported}</strong>
                    </li>
                    <li>
                      <span>Docs. con ≥1 anomalía estilométrica</span>
                      <strong>
                        {aggregate.docsWithAnomaly} ({bandPct(aggregate.docsWithAnomaly, aggregate.n)}%)
                      </strong>
                    </li>
                    <li>
                      <span>Anomalías por documento (media)</span>
                      <strong>{aggregate.avgAnomaliesPerDoc.toFixed(2)}</strong>
                    </li>
                    <li>
                      <span>Consistencia estilométrica (media)</span>
                      <strong>{aggregate.avgConsistency.toFixed(2)}%</strong>
                    </li>
                  </ul>
                </div>

                <div className="eval-stats-card">
                  <div className="eval-stats-card-title">Servicio de IA semántica</div>
                  <ul className="eval-stats-list">
                    <li>
                      <span>Análisis con IA operativa</span>
                      <strong>
                        {aggregate.iaOkCount} ({aggregate.iaOkPct.toFixed(1)}%)
                      </strong>
                    </li>
                    <li>
                      <span>Análisis degradado</span>
                      <strong>
                        {aggregate.n - aggregate.iaOkCount} (
                        {(100 - aggregate.iaOkPct).toFixed(1)}%)
                      </strong>
                    </li>
                  </ul>
                  <p className="eval-stats-note">
                    Si el porcentaje degradado es alto, conviene interpretar F1 y similitud con cautela en la tesis.
                  </p>
                </div>
              </div>

              <div className="eval-ideas-box">
                <div className="eval-ideas-title">Ideas para ampliar el reporte (tesis / futuras versiones)</div>
                <ul className="eval-ideas-list">
                  <li>
                    <strong>Matriz de confusión con etiquetas reales:</strong> si anotas manualmente un subconjunto
                    (plagio / no plagio), puedes reportar verdaderos/falsos positivos y negativos — métricas más
                    sólidas que la precisión/recall proxy actuales.
                  </li>
                  <li>
                    <strong>Curva precisión–recall al variar el umbral:</strong> gráfico umbral (40–90%) vs. F1 o
                    recall; encaja muy bien en el capítulo de experimentos.
                  </li>
                  <li>
                    <strong>Evolución en el tiempo:</strong> guardar fecha de cada análisis y mostrar tendencia
                    (promedio de similitud por mes, volumen de envíos).
                  </li>
                  <li>
                    <strong>Desglose por tipo de fuente:</strong> % de coincidencias atribuibles a web vs. corpus
                    interno (el backend ya distingue fuentes en el detalle por documento).
                  </li>
                  <li>
                    <strong>Talla del texto:</strong> correlación entre número de palabras del PDF y tiempo de
                    análisis o número de matches (valora la escalabilidad).
                  </li>
                </ul>
              </div>
            </div>
          )}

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