export function cents(value:string):bigint;
export function decimal(value:bigint):string;
export function depositUsd(price:string,percent:number):string;
export function csrfEqual(a:unknown,b:unknown):boolean;
export interface PrivateEnvelope {version:number;iv:string;tag:string;data:string;[key:string]:string|number;}
export function sealJSON(value:unknown,key:string):PrivateEnvelope;
export function openJSON(envelope:unknown,key:string):unknown;
export function assertLocalDatabase(value:string,kind?:'development'|'test'):true;
export const manualTransitions:Readonly<Record<string,readonly string[]>>;
export function allowsManualTransition(from:string,to:string):boolean;
