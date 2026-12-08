const express = require('express');
const pool = require('../config/database');
const requireAuth = require('../middleware/require-auth');
const { urlFotoPerfil } = require('./users.routes');

const router = express.Router();

function idValido(valor) {
    const id = Number(valor);
    return Number.isInteger(id) && id > 0 ? id : null;
}

// Confere o texto do comentário. Devolve o texto limpo ou null se for inválido.
function conteudoValido(valor) {
    const conteudo = String(valor || '').trim();
    return conteudo && conteudo.length <= 500 ? conteudo : null;
}

const ERRO_CONTEUDO = 'O comentário deve ter entre 1 e 500 caracteres.';

const SELECT_COMENTARIO = `
    SELECT c.id, c.conteudo, c.data_comentario, c.data_edicao, c.id_receita,
           u.id AS id_usuario, u.nome AS nome_usuario, u.foto_atualizada
    FROM Comentarios c
    INNER JOIN Usuario u ON u.id = c.id_usuario`;

// Troca a data da foto pela URL pronta, que é o que o navegador precisa.
function formatarComentario(linha) {
    const { foto_atualizada: fotoAtualizada, ...comentario } = linha;
    return { ...comentario, foto_usuario_url: urlFotoPerfil(linha.id_usuario, fotoAtualizada) };
}

// READ (usado também pela página da receita): comentários de uma receita, do mais novo ao mais antigo.
async function buscarComentarios(idReceita) {
    const [linhas] = await pool.execute(
        `${SELECT_COMENTARIO}
         WHERE c.id_receita = ?
         ORDER BY c.data_comentario DESC, c.id DESC`,
        [idReceita]
    );
    return linhas.map(formatarComentario);
}

async function buscarComentario(id) {
    const [linhas] = await pool.execute(`${SELECT_COMENTARIO} WHERE c.id = ? LIMIT 1`, [id]);
    return linhas.length ? formatarComentario(linhas[0]) : null;
}

// READ: lista os comentários de uma receita.
router.get('/receitas/:id/comentarios', async (req, res) => {
    const id = idValido(req.params.id);
    if (!id) return res.status(400).json({ erro: 'Identificador de receita inválido.' });

    try {
        res.json({ comentarios: await buscarComentarios(id) });
    } catch (error) {
        console.error('Erro ao listar comentários:', error.message);
        res.status(500).json({ erro: 'Não foi possível carregar os comentários.' });
    }
});

// CREATE: publica um comentário (precisa estar logado).
router.post('/receitas/:id/comentarios', requireAuth, async (req, res) => {
    const id = idValido(req.params.id);
    const conteudo = conteudoValido(req.body.conteudo);

    if (!id) return res.status(400).json({ erro: 'Identificador de receita inválido.' });
    if (!conteudo) return res.status(400).json({ erro: ERRO_CONTEUDO });

    try {
        const [receitas] = await pool.execute('SELECT id FROM Receitas WHERE id = ? LIMIT 1', [id]);
        if (receitas.length === 0) return res.status(404).json({ erro: 'Receita não encontrada.' });

        const [resultado] = await pool.execute(
            'INSERT INTO Comentarios (conteudo, id_usuario, id_receita) VALUES (?, ?, ?)',
            [conteudo, req.session.usuario.id, id]
        );

        res.status(201).json({ comentario: await buscarComentario(resultado.insertId) });
    } catch (error) {
        console.error('Erro ao salvar comentário:', error.message);
        res.status(500).json({ erro: 'Não foi possível publicar o comentário.' });
    }
});

// Garante que o comentário existe e pertence ao usuário logado.
// Responde o erro e devolve false quando não puder continuar.
async function conferirAutor(req, res, id) {
    const [linhas] = await pool.execute('SELECT id_usuario FROM Comentarios WHERE id = ? LIMIT 1', [id]);
    if (linhas.length === 0) {
        res.status(404).json({ erro: 'Comentário não encontrado.' });
        return false;
    }
    if (linhas[0].id_usuario !== req.session.usuario.id) {
        res.status(403).json({ erro: 'Você só pode alterar os seus próprios comentários.' });
        return false;
    }
    return true;
}

// UPDATE: edita o texto de um comentário (só o autor).
router.put('/comentarios/:id', requireAuth, async (req, res) => {
    const id = idValido(req.params.id);
    const conteudo = conteudoValido(req.body.conteudo);

    if (!id) return res.status(400).json({ erro: 'Identificador de comentário inválido.' });
    if (!conteudo) return res.status(400).json({ erro: ERRO_CONTEUDO });

    try {
        if (!(await conferirAutor(req, res, id))) return;

        await pool.execute(
            'UPDATE Comentarios SET conteudo = ?, data_edicao = NOW() WHERE id = ?',
            [conteudo, id]
        );
        res.json({ comentario: await buscarComentario(id) });
    } catch (error) {
        console.error('Erro ao editar comentário:', error.message);
        res.status(500).json({ erro: 'Não foi possível editar o comentário.' });
    }
});

// DELETE: apaga um comentário (só o autor).
router.delete('/comentarios/:id', requireAuth, async (req, res) => {
    const id = idValido(req.params.id);
    if (!id) return res.status(400).json({ erro: 'Identificador de comentário inválido.' });

    try {
        if (!(await conferirAutor(req, res, id))) return;

        await pool.execute('DELETE FROM Comentarios WHERE id = ?', [id]);
        res.json({ ok: true });
    } catch (error) {
        console.error('Erro ao excluir comentário:', error.message);
        res.status(500).json({ erro: 'Não foi possível excluir o comentário.' });
    }
});

module.exports = router;
module.exports.buscarComentarios = buscarComentarios;
