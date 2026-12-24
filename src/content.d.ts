declare module '*.kdl' {
  export interface Node { name: string; args: any[]; props: Record<string, any>; children: Node[] }
  const nodes: Node[];
  export default nodes;
}
