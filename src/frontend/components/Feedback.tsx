import {AlertCircle} from 'lucide-react';
import type {FeedbackError} from '../models/feedback';

export type FeedbackAction = {label:string;description:string;onClick:()=>void};

export default function Feedback({id,error,onRetry,action,disabled=false,retryLabel='Erneut versuchen'}:{id:string;error:FeedbackError;onRetry?:()=>void;action?:FeedbackAction;disabled?:boolean;retryLabel?:string}) {
  return <div id={id} className="feedback" role="alert" tabIndex={-1}>
    <AlertCircle className="feedback-icon" size={17} aria-hidden="true"/>
    <div className="feedback-content">
      <div className="feedback-title">{error.title}</div>
      <p className="feedback-message">{error.message}</p>
      {error.details&&<details><summary>Technische Details</summary><pre>{error.details}</pre></details>}
      {action&&<p className="feedback-action-note">{action.description}</p>}
      {(onRetry||action)&&<div className="feedback-actions">
        {onRetry&&<button type="button" className="retry" disabled={disabled} onClick={onRetry}>{retryLabel}</button>}
        {action&&<button type="button" className="feedback-action" disabled={disabled} onClick={action.onClick}>{action.label}</button>}
      </div>}
    </div>
  </div>;
}
