import type { Media } from '../model.ts'
export type Expression = {
  id: string
  title:string
  question:string
  description:string
  targetLabel?:string
  choices:readonly {id:string;label:string}[]
  format:(medium:string,choiceId:string,target?:string)=>string
}
export type Values = Record<string,string>
export type ActivityProps = { media:readonly Media[]; period:string; values:Values; onChange:(next:Values)=>void }
