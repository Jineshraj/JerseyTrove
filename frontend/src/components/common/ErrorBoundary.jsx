import { Component } from "react";

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    console.error("Uncaught render error:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-6 text-center">
          <h1 className="text-2xl font-black uppercase tracking-wide text-slate-900">
            Something went wrong
          </h1>
          <p className="mt-2 text-sm font-medium text-slate-500">
            Please refresh or go home.
          </p>
          <button
            type="button"
            onClick={() => window.location.assign("/")}
            className="mt-6 bg-black px-8 py-4 text-xs font-bold uppercase tracking-[0.2em] text-white transition hover:bg-slate-800"
          >
            Go home
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
