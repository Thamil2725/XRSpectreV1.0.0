import { Component } from 'react';
import './ErrorBoundary.css';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('ErrorBoundary caught:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="errb">
          <div className="errb__card ds-card">
            <h1 className="errb__title">Something went wrong</h1>
            <p className="errb__text">An unexpected error occurred. Please try reloading the page.</p>
            <button className="ds-btn ds-btn--primary" onClick={() => window.location.reload()}>
              Reload page
            </button>
            {this.props.showDetails && (
              <pre className="ds-code errb__details">{this.state.error?.stack}</pre>
            )}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
