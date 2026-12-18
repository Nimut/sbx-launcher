import appConfig from '../../app-config.json' with {type:'json'};
import type {Sandbox} from './sandbox.ts';

export const agents=['claude','codex','copilot','cursor','devin','docker-agent','droid','gemini','kiro','opencode','shell'];

export function suggestedDisplayName(agent:string,projectDir:string):string {
  const folder=projectDir.split(/[\\/]/).filter(Boolean).at(-1);
  if(!agent||!folder||/^[a-z]:$/i.test(folder))return '';
  return `${agent}-${folder}`.slice(0,appConfig.inputLimits.displayName).replace(/[\uD800-\uDBFF]$/,'');
}

export function createdSandbox(before:Sandbox[],after:Sandbox[],agent:string):Sandbox|undefined {
  const previous=new Set(before.map(item=>item.name));
  const added=after.filter(item=>!previous.has(item.name)&&item.agent===agent);
  return added.length===1?added[0]:undefined;
}

export type SandboxResources={
  cpus?:number;
  memoryMib?:number;
  rootSizeGib?:number;
  dockerSizeGib?:number;
};

export type CreateSandboxRequest=SandboxResources & {
  agent:string;
  projectDir:string;
};

export type SandboxCreationForm=CreateSandboxRequest & {label:string};
