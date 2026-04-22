import React, { useState } from 'react';
import './App.css';
import UploadForm from './components/UploadForm';
import Results from './components/Results';
import EvaluationReport from './components/EvaluationReport';

function App() {
  const [result, setResult] = useState(null);
  const [view, setView] = useState('analyzer'); // 'analyzer' | 'evaluation'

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
              <UploadForm setResult={setResult} />
            </div>
            {result && <Results result={result} />}
          </>
        )}

        {view === 'evaluation' && <EvaluationReport />}
      </div>
    </>
  );
}

export default App;