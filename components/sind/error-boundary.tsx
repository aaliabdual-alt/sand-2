'use client'

import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle, RotateCcw } from 'lucide-react'

interface ErrorBoundaryState {
  hasError: boolean
  message: string
}

export class ErrorBoundary extends Component<{ children: ReactNode; onResetView?: () => void }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'حدث خطأ غير متوقع أثناء عرض هذه الواجهة.',
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (typeof console !== 'undefined') {
      console.error('Sind ErrorBoundary caught error:', error, info)
    }
  }

  handleRecover = () => {
    this.setState({ hasError: false, message: '' })
    this.props.onResetView?.()
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="error-boundary-card" role="alert" dir="rtl">
          <div className="error-boundary-icon">
            <AlertTriangle size={24} />
          </div>
          <h2>حدث تعثر مؤقت في العرض</h2>
          <p>{this.state.message}</p>
          <p className="field-hint">بياناتك المحلية المشفّرة محفوظة بأمان ولم تتأثر.</p>
          <div className="modal-actions">
            <button type="button" className="button button-primary button-md" onClick={this.handleRecover}>
              <RotateCcw size={16} /> إعادة تحميل القسم
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
