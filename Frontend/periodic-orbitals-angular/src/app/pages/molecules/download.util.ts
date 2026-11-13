/** Baixa um Blob como arquivo, usando um link temporário. */
export function baixarBlob(nome: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = nome;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function baixarTexto(nome: string, conteudo: string, tipo = 'text/plain'): void {
  baixarBlob(nome, new Blob([conteudo], { type: `${tipo};charset=utf-8` }));
}

/** Converte um SVG (texto) em PNG usando um canvas. */
export function svgParaPng(svg: string, largura: number, altura: number): Promise<Blob | null> {
  return new Promise((resolver, rejeitar) => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    const imagem = new Image();
    imagem.onload = () => {
      const tela = document.createElement('canvas');
      tela.width = largura;
      tela.height = altura;
      const ctx = tela.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        rejeitar(new Error('Canvas indisponível.'));
        return;
      }
      ctx.drawImage(imagem, 0, 0, largura, altura);
      URL.revokeObjectURL(url);
      tela.toBlob((b) => resolver(b), 'image/png');
    };
    imagem.onerror = () => {
      URL.revokeObjectURL(url);
      rejeitar(new Error('Não foi possível renderizar a imagem.'));
    };
    imagem.src = url;
  });
}
