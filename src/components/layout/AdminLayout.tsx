import Workspace, { type WorkspaceProps } from './Workspace';

export default function AdminLayout(props: WorkspaceProps) {
  return <Workspace area="admin" {...props}/>;
}
