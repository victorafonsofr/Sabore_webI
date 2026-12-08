const express = require('express');
const pool = require('../config/database');
const requireAuth = require('../middleware/require-auth');

const router = express.Router();

// O usuário vem sempre da sessão, nunca do corpo da requisição.
// Assim ninguém consegue curtir ou descurtir em nome de outra pessoa.

function idValido(valor) {
    const id = Number(valor);
    return Number.isInteger(id) && id > 0 ? id : null;
}

// Lista os IDs das receitas curtidas pelo usuário logado.
router.get('/curtidas', requireAuth, async (req, res) => {
    try {
        const [curtidas] = await pool.execute(
            'SELECT id_receita FROM Curtidas WHERE id_usuario = ?',
            [req.session.usuario.id]
        );
        res.set('Cache-Control', 'no-store');
        res.json(curtidas.map((curtida) => curtida.id_receita));
    } catch (error) {
        console.error('Erro ao listar curtidas:', error.message);
        res.status(500).json({ erro: 'Não foi possível carregar suas curtidas.' });
    }
});

router.put('/receitas/:id/curtida', requireAuth, async (req, res) => {
    const id = idValido(req.params.id);
    if (!id) return res.status(400).json({ erro: 'Identificador de receita inválido.' });

    try {
        const [receitas] = await pool.execute('SELECT id FROM Receitas WHERE id = ? LIMIT 1', [id]);
        if (receitas.length === 0) return res.status(404).json({ erro: 'Receita não encontrada.' });

        // Curtir de novo não duplica o registro (restrição UNIQUE).
        await pool.execute(
            `INSERT INTO Curtidas (id_usuario, id_receita, data_curtida)
             VALUES (?, ?, CURDATE())
             ON DUPLICATE KEY UPDATE id = id`,
            [req.session.usuario.id, id]
        );
        res.json({ curtida: true });
    } catch (error) {
        console.error('Erro ao curtir receita:', error.message);
        res.status(500).json({ erro: 'Não foi possível curtir a receita.' });
    }
});

router.delete('/receitas/:id/curtida', requireAuth, async (req, res) => {
    const id = idValido(req.params.id);
    if (!id) return res.status(400).json({ erro: 'Identificador de receita inválido.' });

    try {
        await pool.execute(
            'DELETE FROM Curtidas WHERE id_usuario = ? AND id_receita = ?',
            [req.session.usuario.id, id]
        );
        res.json({ curtida: false });
    } catch (error) {
        console.error('Erro ao remover curtida:', error.message);
        res.status(500).json({ erro: 'Não foi possível remover a curtida.' });
    }
});

// Remove todas as curtidas do usuário logado.
router.delete('/curtidas', requireAuth, async (req, res) => {
    try {
        await pool.execute('DELETE FROM Curtidas WHERE id_usuario = ?', [req.session.usuario.id]);
        res.json({ mensagem: 'Curtidas removidas.' });
    } catch (error) {
        console.error('Erro ao remover curtidas:', error.message);
        res.status(500).json({ erro: 'Não foi possível remover as curtidas.' });
    }
});

module.exports = router;
