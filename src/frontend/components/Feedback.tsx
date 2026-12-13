import {AlertCircle} from 'lucide-react';
import type {FeedbackError} from '../models/feedback';

export default function Feedback({id,error,onRetry,disabled=false,retryLabel='Erneut versuchen'}:{id:string;error:FeedbackError;onRetry?:()=>void;disabled?:boolean;retryLabel?:string}) {
  return <div id={id} className="feedback" role="alert" tabIndex={-1}>
    <AlertCircle className="feedback-icon" size={17} aria-hidden="true"/>
    <div className="feedback-content">
      <div className="feedback-title">{error.title}</div>
      <p className="feedback-message">{error.message}</p>
      {error.details&&<details><summary>Technische Details</summary><pre>{error.details}</pre></details>}
      {onRetry&&<button type="button" className="retry" disabled={disabled} onClick={onRetry}>{retryLabel}</button>}
    </div>
  </div>;
}
