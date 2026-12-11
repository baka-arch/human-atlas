import {Component,Suspense,type ReactNode} from 'react';

export default class StudyContent extends Component<{children:ReactNode}> {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){
    if(this.state.failed)return <p role="alert">Study content could not load. Reconnect and reload the atlas to retry.</p>;
    return <Suspense fallback={<p role="status">Loading study content…</p>}>{this.props.children}</Suspense>;
  }
}
