const express = require('express');
const pool = require('../config/database');
const requireAuth = require('../middleware/require-auth');
const { tipoImagem } = require('../utils/imagem');

const router = express.Router();

// A foto já chega reduzida pelo navegador (256x256), então 300 KB sobra.
const MAXIMO_FOTO_PERFIL = 300 * 1024;
const TIPOS_ACEITOS = ['image/jpeg', 'image/png', 'image/webp'];

function idValido(valor) {
    const id = Number(valor);
    return Number.isInteger(id) && id > 0 ? id : null;
}

// Endereço público da foto. O ?v= muda a cada troca, então o navegador não mostra a antiga.
function urlFotoPerfil(idUsuario, fotoAtualizada) {
    if (!fotoAtualizada) return null;
    return `/api/usuarios/${idUsuario}/foto?v=${encodeURIComponent(fotoAtualizada)}`;
}

// Envia (ou troca) a foto de perfil do usuário logado.
router.put('/usuarios/me/foto', requireAuth, async (req, res) => {
    const base64 = typeof req.body.foto === 'string' ? req.body.foto : '';
    if (!base64) return res.status(400).json({ erro: 'Escolha uma foto.' });

    const foto = Buffer.from(base64, 'base64');
    if (foto.length === 0 || foto.length > MAXIMO_FOTO_PERFIL || !TIPOS_ACEITOS.includes(tipoImagem(foto))) {
        return res.status(400).json({ erro: 'Envie uma foto JPG, PNG ou WEBP com até 300 KB.' });
    }

    try {
        const idUsuario = req.session.usuario.id;
        await pool.execute(
            'UPDATE Usuario SET foto = ?, foto_atualizada = NOW() WHERE id = ?',
            [foto, idUsuario]
        );
        const [linhas] = await pool.execute(
            'SELECT foto_atualizada FROM Usuario WHERE id = ? LIMIT 1',
            [idUsuario]
        );
        res.json({ foto_url: urlFotoPerfil(idUsuario, linhas[0] && linhas[0].foto_atualizada) });
    } catch (error) {
        console.error('Erro ao salvar foto de perfil:', error.message);
        res.status(500).json({ erro: 'Não foi possível salvar a foto.' });
    }
});

// Remove a foto e volta para o ícone padrão.
router.delete('/usuarios/me/foto', requireAuth, async (req, res) => {
    try {
        await pool.execute(
            'UPDATE Usuario SET foto = NULL, foto_atualizada = NULL WHERE id = ?',
            [req.session.usuario.id]
        );
        res.json({ foto_url: null });
    } catch (error) {
        console.error('Erro ao remover foto de perfil:', error.message);
        res.status(500).json({ erro: 'Não foi possível remover a foto.' });
    }
});

// Devolve os bytes da foto. É pública para poder aparecer em comentários e receitas depois.
router.get('/usuarios/:id/foto', async (req, res) => {
    const id = idValido(req.params.id);
    if (!id) return res.status(400).json({ erro: 'Identificador de usuário inválido.' });

    try {
        const [linhas] = await pool.execute('SELECT foto FROM Usuario WHERE id = ? LIMIT 1', [id]);
        if (linhas.length === 0 || !linhas[0].foto) {
            return res.status(404).json({ erro: 'Este usuário não possui foto.' });
        }

        const foto = linhas[0].foto;
        res.set('Content-Type', tipoImagem(foto));
        // Pode guardar em cache por bastante tempo: a URL muda (?v=) quando a foto muda.
        res.set('Cache-Control', 'public, max-age=86400');
        res.send(foto);
    } catch (error) {
        console.error('Erro ao buscar foto de perfil:', error.message);
        res.status(500).json({ erro: 'Não foi possível carregar a foto.' });
    }
});

module.exports = router;
module.exports.urlFotoPerfil = urlFotoPerfil;
