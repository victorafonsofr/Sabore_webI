// Descobre o tipo da imagem pelos primeiros bytes (não confia na extensão).
function tipoImagem(imagem) {
    if (!imagem || imagem.length < 4) return 'application/octet-stream';

    if (imagem.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
        return 'image/png';
    }
    if (imagem[0] === 0xff && imagem[1] === 0xd8 && imagem[2] === 0xff) {
        return 'image/jpeg';
    }
    if (imagem.subarray(0, 4).toString() === 'GIF8') return 'image/gif';
    if (imagem.subarray(0, 4).toString() === 'RIFF' && imagem.subarray(8, 12).toString() === 'WEBP') {
        return 'image/webp';
    }

    return 'application/octet-stream';
}

module.exports = { tipoImagem };
