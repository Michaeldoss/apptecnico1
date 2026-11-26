import Workspace, { type WorkspaceProps } from './Workspace';

export default function CustomerLayout(props: WorkspaceProps) {
  return <Workspace area="cliente" {...props}/>;
}
