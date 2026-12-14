import { Component, type ReactNode } from 'react';
import { ChunkLoadError } from './chunk-error';

/** `chunk`: o download do pedaço falhou (dá para tentar de novo); `crash`: quebrou ao desenhar. */
export type HoloFailure = 'chunk' | 'crash';

interface Props {
  /** Chamado uma vez quando o holograma falha: a tela volta para o modo Dados com o aviso. */
  onError(kind: HoloFailure): void;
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

  componentDidCatch(error: unknown) {
    this.props.onError(error instanceof ChunkLoadError ? 'chunk' : 'crash');
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
