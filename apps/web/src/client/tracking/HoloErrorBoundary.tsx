import { Component, type ReactNode } from 'react';

interface Props {
  /** Chamado uma vez quando o holograma falha: a tela volta para o modo Dados com o aviso. */
  onError(): void;
  children: ReactNode;
}

interface State {
  failed: boolean;
}

/**
 * Pedaço do holograma que não carregou (rede) ou que quebrou ao desenhar (Three.js): em vez de
 * deixar a tela em branco, some e avisa, pelo mesmo caminho da perda de contexto WebGL.
 */
export class HoloErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
