import {useNProgress} from '@tanem/react-nprogress';
import type {ButtonHTMLAttributes} from 'react';
import '../styles/progressButton.css';

type ProgressButtonProps=ButtonHTMLAttributes<HTMLButtonElement>&{
  busy:boolean;
  failed:boolean;
  pendingLabel:string;
};

export default function ProgressButton({busy,failed,pendingLabel,disabled,children,className,...props}:ProgressButtonProps){
  const {progress,isFinished}=useNProgress({
    isAnimating:busy,
    incrementDuration:350,
    animationDuration:480,
    // Smaller steps leave room for slow commands. Only completion reaches 100%.
    increment:value=>value+0.03*(0.95-value)**2,
  });
  const active=busy||(!isFinished&&!failed);
  return <button {...props} className={`progress-button ${className??''}`} disabled={disabled||active} aria-busy={active}>
    {!failed&&!isFinished&&<span className="progress-fill" data-complete={progress===1||undefined} aria-hidden="true" style={{width:`${progress*100}%`}}/>}
    <span className="progress-label" aria-hidden={active}>{children}</span>
    <span className="progress-label" aria-hidden={!active}>{pendingLabel}</span>
  </button>;
}
