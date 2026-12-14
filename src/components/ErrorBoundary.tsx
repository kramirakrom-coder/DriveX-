import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'Непредвиденная ошибка интерфейса',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('DriveX ErrorBoundary:', error, errorInfo);
  }

  private handleReload = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
    window.location.reload();
  };

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full bg-[#080B12] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#111723] border border-slate-800 rounded-2xl p-6 space-y-4">
            <div className="w-12 h-12 rounded-xl bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-400">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-xl font-semibold text-white">Произошёл сбой в приложении</h2>
              <p className="text-sm text-slate-400 leading-relaxed">
                DriveX столкнулся с неожиданной ошибкой. Перезагрузите экран, чтобы восстановить навигацию.
              </p>
            </div>
            <div className="text-xs font-mono-tabular text-slate-500 bg-[#080B12] border border-slate-800/80 rounded-lg p-3 break-words">
              {this.state.errorMessage}
            </div>
            <button
              type="button"
              onClick={this.handleReload}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Перезагрузить DriveX</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
