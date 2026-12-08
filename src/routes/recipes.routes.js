const express = require('express');
const pool = require('../config/database');
const requireAuth = require('../middleware/require-auth');
const { tipoImagem } = require('../utils/imagem');

const router = express.Router();

function idValido(valor) {
    const id = Number(valor);
    return Number.isInteger(id) && id > 0 ? id : null;
}

const MAXIMO_FOTO = 700 * 1024;

// Confere e limpa os dados enviados pelo formulário de publicação.
function validarReceita(corpo) {
    const texto = (valor) => (typeof valor === 'string' ? valor.trim() : '');
    const receita = {
        nome: texto(corpo.nome_receita),
        descricao: texto(corpo.descricao),
        dificuldade: corpo.dificuldade,
        tempo: Number(corpo.tempo_preparo),
        preparo: texto(corpo.modo_preparo),
        categoria: idValido(corpo.id_categoria),
        ingredientes: [],
        imagem: null
    };

    if (!receita.nome || receita.nome.length > 100) return { erro: 'O nome deve ter entre 1 e 100 caracteres.' };
    if (!receita.descricao || receita.descricao.length > 255) return { erro: 'A descrição deve ter entre 1 e 255 caracteres.' };
    if (!['Fácil', 'Médio', 'Difícil'].includes(receita.dificuldade)) return { erro: 'Escolha a dificuldade.' };
    if (!Number.isInteger(receita.tempo) || receita.tempo < 1 || receita.tempo > 10080) {
        return { erro: 'Informe o tempo de preparo em minutos.' };
    }
    if (!receita.preparo || receita.preparo.length > 5000) return { erro: 'O modo de preparo deve ter entre 1 e 5000 caracteres.' };
    if (!receita.categoria) return { erro: 'Escolha uma categoria.' };

    const lista = corpo.ingredientes;
    if (!Array.isArray(lista) || lista.length === 0 || lista.length > 50) {
        return { erro: 'Informe de 1 a 50 ingredientes.' };
    }

    for (const item of lista) {
        const nome = texto(item && item.nome);
        const unidade = texto(item && item.unidade);
        const quantidade = item && item.quantidade ? Number(item.quantidade) : null;

        if (!nome || nome.length > 100) return { erro: 'Cada ingrediente precisa de um nome com até 100 caracteres.' };
        if (unidade.length > 30) return { erro: 'A unidade deve ter no máximo 30 caracteres.' };
        if (quantidade !== null && !(quantidade >= 0.01 && quantidade <= 99999999)) {
            return { erro: `Quantidade inválida em "${nome}".` };
        }
        receita.ingredientes.push({ nome, unidade: unidade || null, quantidade });
    }

    if (corpo.imagem) {
        const imagem = Buffer.from(String(corpo.imagem), 'base64');
        if (imagem.length > MAXIMO_FOTO || tipoImagem(imagem) === 'application/octet-stream') {
            return { erro: 'Envie uma foto válida com até 700 KB.' };
        }
        receita.imagem = imagem;
    }

    return { receita };
}

// Publica uma receita em nome do usuário logado.
router.post('/receitas', requireAuth, async (req, res) => {
    const { erro, receita } = validarReceita(req.body);
    if (erro) return res.status(400).json({ erro });

    let conexao;
    try {
        conexao = await pool.getConnection();
        // Transação: ou salva a receita com todos os ingredientes, ou não salva nada.
        await conexao.beginTransaction();

        const [categorias] = await conexao.execute('SELECT id FROM Categorias WHERE id = ?', [receita.categoria]);
        if (categorias.length === 0) {
            await conexao.rollback();
            return res.status(400).json({ erro: 'Categoria inválida.' });
        }

        const [resultado] = await conexao.execute(
            `INSERT INTO Receitas
                (nome_receita, descricao, dificuldade, tempo_preparo, modo_preparo, imagem, id_categoria, id_usuario)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [receita.nome, receita.descricao, receita.dificuldade, receita.tempo,
                receita.preparo, receita.imagem, receita.categoria, req.session.usuario.id]
        );

        const usados = new Set();
        for (const ingrediente of receita.ingredientes) {
            // Reaproveita o ingrediente se ele já estiver cadastrado.
            const [existentes] = await conexao.execute(
                'SELECT id FROM Ingredientes WHERE descricao_ingrediente = ? LIMIT 1',
                [ingrediente.nome]
            );
            let idIngrediente = existentes.length ? existentes[0].id : null;

            if (!idIngrediente) {
                const [novo] = await conexao.execute(
                    'INSERT INTO Ingredientes (descricao_ingrediente) VALUES (?)',
                    [ingrediente.nome]
                );
                idIngrediente = novo.insertId;
            }

            if (usados.has(idIngrediente)) {
                await conexao.rollback();
                return res.status(400).json({ erro: `O ingrediente "${ingrediente.nome}" está repetido.` });
            }
            usados.add(idIngrediente);

            await conexao.execute(
                `INSERT INTO Receita_Ingrediente (id_receita, id_ingrediente, quantidade, unidade_medida)
                 VALUES (?, ?, ?, ?)`,
                [resultado.insertId, idIngrediente, ingrediente.quantidade, ingrediente.unidade]
            );
        }

        await conexao.commit();
        res.status(201).json({ id: resultado.insertId });
    } catch (error) {
        if (conexao) await conexao.rollback().catch(() => {});
        console.error('Erro ao publicar receita:', error.message);
        res.status(500).json({ erro: 'Não foi possível publicar a receita.' });
    } finally {
        if (conexao) conexao.release();
    }
});

router.get('/categorias', async (req, res) => {
    try {
        const [categorias] = await pool.query(
            'SELECT id, nome_categoria FROM Categorias ORDER BY nome_categoria'
        );
        res.json(categorias);
    } catch (error) {
        console.error('Erro ao listar categorias:', error.message);
        res.status(500).json({ erro: 'Não foi possível carregar as categorias.' });
    }
});

router.get('/receitas', async (req, res) => {
    const busca = String(req.query.busca || '').trim();
    const categoria = req.query.categoria ? idValido(req.query.categoria) : null;

    if (req.query.categoria && !categoria) {
        return res.status(400).json({ erro: 'Categoria inválida.' });
    }

    const condicoes = [];
    const parametros = [];

    if (busca) {
        condicoes.push('(r.nome_receita LIKE ? OR r.descricao LIKE ?)');
        parametros.push(`%${busca}%`, `%${busca}%`);
    }

    if (categoria) {
        condicoes.push('r.id_categoria = ?');
        parametros.push(categoria);
    }

    const where = condicoes.length ? `WHERE ${condicoes.join(' AND ')}` : '';

    try {
        const [receitas] = await pool.execute(
            `SELECT r.id, r.nome_receita, r.descricao, r.dificuldade,
                    r.tempo_preparo, r.id_categoria,
                    c.nome_categoria,
                    (r.imagem IS NOT NULL) AS possui_imagem
             FROM Receitas r
             INNER JOIN Categorias c ON c.id = r.id_categoria
             ${where}
             ORDER BY r.id DESC`,
            parametros
        );

        res.json(receitas.map((receita) => ({
            ...receita,
            imagem_url: receita.possui_imagem ? `/api/receitas/${receita.id}/imagem` : null
        })));
    } catch (error) {
        console.error('Erro ao listar receitas:', error.message);
        res.status(500).json({ erro: 'Não foi possível carregar as receitas.' });
    }
});

// A coluna imagem do SQL é BLOB. A rota devolve os bytes sem expor o conteúdo no JSON.
router.get('/receitas/:id/imagem', async (req, res) => {
    const id = idValido(req.params.id);
    if (!id) return res.status(400).json({ erro: 'Identificador de receita inválido.' });

    try {
        const [linhas] = await pool.execute('SELECT imagem FROM Receitas WHERE id = ? LIMIT 1', [id]);
        if (linhas.length === 0 || !linhas[0].imagem) {
            return res.status(404).json({ erro: 'Esta receita não possui imagem cadastrada.' });
        }

        const imagem = linhas[0].imagem;
        res.set('Content-Type', tipoImagem(imagem));
        res.set('Cache-Control', 'public, max-age=3600');
        res.send(imagem);
    } catch (error) {
        console.error('Erro ao buscar imagem:', error.message);
        res.status(500).json({ erro: 'Não foi possível carregar a imagem.' });
    }
});

router.get('/receitas/:id', async (req, res) => {
    const id = idValido(req.params.id);
    if (!id) return res.status(400).json({ erro: 'Identificador de receita inválido.' });

    try {
        const [receitas] = await pool.execute(
            `SELECT r.id, r.nome_receita, r.descricao, r.dificuldade,
                    r.tempo_preparo, r.modo_preparo, r.id_categoria,
                    c.nome_categoria, (r.imagem IS NOT NULL) AS possui_imagem,
                    u.nome AS nome_autor
             FROM Receitas r
             INNER JOIN Categorias c ON c.id = r.id_categoria
             LEFT JOIN Usuario u ON u.id = r.id_usuario
             WHERE r.id = ? LIMIT 1`,
            [id]
        );

        if (receitas.length === 0) {
            return res.status(404).json({ erro: 'Receita não encontrada.' });
        }

        const [ingredientes] = await pool.execute(
            `SELECT i.id, i.descricao_ingrediente, ri.quantidade, ri.unidade_medida
             FROM Receita_Ingrediente ri
             INNER JOIN Ingredientes i ON i.id = ri.id_ingrediente
             WHERE ri.id_receita = ?
             ORDER BY i.descricao_ingrediente`,
            [id]
        );

        const [comentarios] = await pool.execute(
            `SELECT c.id, c.conteudo, c.data_comentario,
                    u.id AS id_usuario, u.nome AS nome_usuario
             FROM Comentarios c
             INNER JOIN Usuario u ON u.id = c.id_usuario
             WHERE c.id_receita = ?
             ORDER BY c.data_comentario DESC, c.id DESC`,
            [id]
        );

        const receita = receitas[0];
        res.json({
            ...receita,
            imagem_url: receita.possui_imagem ? `/api/receitas/${id}/imagem` : null,
            ingredientes,
            comentarios
        });
    } catch (error) {
        console.error('Erro ao buscar receita:', error.message);
        res.status(500).json({ erro: 'Não foi possível carregar esta receita.' });
    }
});

router.post('/receitas/:id/comentarios', requireAuth, async (req, res) => {
    const id = idValido(req.params.id);
    const conteudo = String(req.body.conteudo || '').trim();

    if (!id) return res.status(400).json({ erro: 'Identificador de receita inválido.' });
    if (!conteudo || conteudo.length > 500) {
        return res.status(400).json({ erro: 'O comentário deve ter entre 1 e 500 caracteres.' });
    }

    try {
        const [receitas] = await pool.execute('SELECT id FROM Receitas WHERE id = ? LIMIT 1', [id]);
        if (receitas.length === 0) return res.status(404).json({ erro: 'Receita não encontrada.' });

        const [resultado] = await pool.execute(
            'INSERT INTO Comentarios (conteudo, id_usuario, id_receita) VALUES (?, ?, ?)',
            [conteudo, req.session.usuario.id, id]
        );

        const [comentarios] = await pool.execute(
            `SELECT c.id, c.conteudo, c.data_comentario,
                    u.id AS id_usuario, u.nome AS nome_usuario
             FROM Comentarios c
             INNER JOIN Usuario u ON u.id = c.id_usuario
             WHERE c.id = ? LIMIT 1`,
            [resultado.insertId]
        );

        res.status(201).json({ comentario: comentarios[0] });
    } catch (error) {
        console.error('Erro ao salvar comentário:', error.message);
        res.status(500).json({ erro: 'Não foi possível publicar o comentário.' });
    }
});

module.exports = router;