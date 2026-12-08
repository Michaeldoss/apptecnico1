export type Post = {id:string; autor:string; nome:string; papel:string; produto:string|null; legenda:string; story:boolean; arquivos:string[]; criado:string};
export type Comment = {id:string; post:string; autor:string; nome:string; papel:string; texto:string; criado:string};
