import React, { useMemo, useState } from 'react';
import './App.css';
import UploadForm from './components/UploadForm';
import Results from './components/Results';
import EvaluationReport from './components/EvaluationReport';
import BatchResultsSummary from './components/BatchResultsSummary';

function App() {
  const [result, setResult] = useState(null);
  const [batchResults, setBatchResults] = useState(null);
  const [activeBatchIndex, setActiveBatchIndex] = useState(0);
  const [view, setView] = useState('analyzer'); // 'analyzer' | 'evaluation'

  const displayedResult = useMemo(() => {
    if (batchResults?.length) {
      const entry = batchResults[activeBatchIndex];
      if (entry?.status === 'ok' && entry.result) return entry.result;
      return null;
    }
    return result;
  }, [batchResults, activeBatchIndex, result]);

  const handleBatchSelect = (index) => {
    setActiveBatchIndex(index);
  };

  return (
    <>
      <div className="header">
        <div className="header-left">
          <span className="header-logo">🔍</span>
          <span className="header-title">DetectIA — Prototipo UCE</span>
        </div>
        <div className="header-nav">
          <button
            className={`nav-btn ${view === 'analyzer' ? 'nav-btn--active' : ''}`}
            onClick={() => setView('analyzer')}
          >
            Analizador
          </button>
          <button
            className={`nav-btn ${view === 'evaluation' ? 'nav-btn--active' : ''}`}
            onClick={() => setView('evaluation')}
          >
            Reporte de Evaluación
          </button>
        </div>
      </div>

      <div className="container">
        {view === 'analyzer' && (
          <>
            <div className="card">
              <UploadForm
                setResult={setResult}
                setBatchResults={setBatchResults}
                setActiveBatchIndex={setActiveBatchIndex}
              />
            </div>
            {batchResults?.length > 0 && (
              <div className="card card--flush">
                <BatchResultsSummary
                  items={batchResults}
                  activeIndex={activeBatchIndex}
                  onSelect={handleBatchSelect}
                />
              </div>
            )}
            {displayedResult && <Results result={displayedResult} />}
          </>
        )}

        {view === 'evaluation' && <EvaluationReport />}
      </div>
    </>
  );
}

export default App;