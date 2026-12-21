import { prisma } from "../utils/index.js";
import { formidable } from "formidable";
import { randomUUID } from "crypto";
import path from "path";
import fs from "fs/promises";
import { MercadoPagoConfig, Preference } from "mercadopago";

const client = new MercadoPagoConfig({ accessToken: process.env.MP_ACCESS_TOKEN });

const EXTENSOES = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/webp": ".webp"
};

const pastaProdutos = () =>
    path.join(process.env.UPLOAD_DIR || path.resolve("src/uploads"), "produtos");

const resposta = (tipo, mensagem) => ({ tipo, mensagem });

const mensagemExclusao = (error) =>
    error.code === "P2003"
        ? "Não é possível excluir este registro, pois está sendo utilizado."
        : error.message;

async function removerImagem(url) {
    if (!url) return;
    await fs.rm(path.join(pastaProdutos(), path.basename(url)), { force: true })
        .catch(console.error);
}

async function buscarTodos(cat, ordenacao, novidade) {
    try {
        const where = {};
        if (cat) {
            const categorias = cat.split(",").map(c => c.trim());
            where.categoria = { nome: { in: categorias } };
        }

        if (novidade === "true" || novidade === true) {
            where.novidades = true;
        }

        const include = { produto_imagem: true, categoria: true };

        if (ordenacao === "mais-vendido") {
            // 20 produtos mais vendidos
            const topProducts = await prisma.produtos_pedido.groupBy({
                by: ["id_produto"],
                _count: { id_produto: true },
                orderBy: { _count: { id_produto: "desc" } },
                take: 20
            });

            const ids = topProducts.map(p => p.id_produto);

            const produtos = await prisma.produto.findMany({
                where: { ...where, id: { in: ids } },
                include
            });

            // mantém a ordem de vendas
            return produtos.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
        }

        let orderBy;
        if (ordenacao === "menor-preco") orderBy = { valor: "asc" };
        if (ordenacao === "maior-preco") orderBy = { valor: "desc" };

        return await prisma.produto.findMany({ include, where, orderBy });
    } catch (error) {
        return resposta("error", error.message);
    }
}

async function pesquisa(palavra) {
    try {
        return await prisma.produto.findMany({
            include: { produto_imagem: true, categoria: true },
            where: { nome: { contains: palavra } }
        });
    } catch (error) {
        return resposta("error", error.message);
    }
}

async function buscarUm(id) {
    try {
        const produto = await prisma.produto.findFirst({
            where: { id: Number(id) },
            include: { produto_imagem: true, categoria: true }
        });
        return produto ?? resposta("error", "Registro não encontrado.");
    } catch (error) {
        return resposta("error", error.message);
    }
}

async function criar(dados) {
    try {
        dados.peso = Number(dados.peso);
        await prisma.produto.create({ data: dados });
        return resposta("success", "Registro criado com sucesso!");
    } catch (error) {
        return resposta("error", error.message);
    }
}

async function editar(dados, id) {
    try {
        dados.peso = Number(dados.peso);
        await prisma.produto.update({ where: { id: Number(id) }, data: dados });
        return resposta("success", "Registro editado com sucesso!");
    } catch (error) {
        return resposta("error", error.message);
    }
}

async function deletar(id) {
    try {
        const imagens = await prisma.produto_imagem.findMany({
            where: { id_produto: Number(id) }
        });
        await prisma.produto.delete({ where: { id: Number(id) } });
        await Promise.all(imagens.map(i => removerImagem(i.imagem)));
        return resposta("success", "Registro deletado com sucesso!");
    } catch (error) {
        return resposta("error", mensagemExclusao(error));
    }
}

async function criarImagem(req) {
    let temporario, url;
    try {
        const form = formidable({ maxFileSize: 5 * 1024 * 1024 }); // 5 MB
        const [fields, files] = await form.parse(req);
        const arquivo = files.imagem?.[0];
        if (!arquivo) return resposta("warning", "O arquivo é obrigatório");
        temporario = arquivo.filepath;

        const extensao = EXTENSOES[arquivo.mimetype];
        if (!extensao) {
            return resposta("warning", "O arquivo precisa ser do tipo PNG, JPG ou WEBP");
        }

        const nome = `${randomUUID()}${extensao}`;
        await fs.mkdir(pastaProdutos(), { recursive: true });
        await fs.copyFile(temporario, path.join(pastaProdutos(), nome));

        const base = process.env.PUBLIC_URL || `${req.protocol}://${req.get("host")}`;
        url = `${base}/uploads/produtos/${nome}`;

        await prisma.produto_imagem.create({
            data: { id_produto: Number(fields.id_produto?.[0]), imagem: url }
        });
        return resposta("success", "Registro criado com sucesso!");
    } catch (error) {
        await removerImagem(url);
        return resposta("error", error.message);
    } finally {
        if (temporario) await fs.rm(temporario, { force: true }).catch(console.error);
    }
}

async function buscarTodasImagens() {
    try {
        return await prisma.produto_imagem.findMany();
    } catch (error) {
        return resposta("error", error.message);
    }
}

async function deletarImagem(id) {
    try {
        const registro = await prisma.produto_imagem.delete({ where: { id: Number(id) } });
        await removerImagem(registro.imagem);
        return resposta("success", "Imagem deletada com sucesso.");
    } catch (error) {
        return resposta("error", mensagemExclusao(error));
    }
}

async function criarPreferencia(dados) {
    try {
        const items = [];

        for (const item of dados.products) {
            const quantidade = Number(item.quantity);
            if (!Number.isInteger(quantidade) || quantidade < 1) {
                throw new Error("Quantidade inválida.");
            }

            const produto = await prisma.produto.findUnique({ where: { id: item.id } });
            if (!produto) throw new Error(`Produto ${item.id} não encontrado.`);

            items.push({
                id: produto.id.toString(),
                title: produto.nome,
                quantity: quantidade,
                currency_id: "BRL",
                unit_price: Number(produto.valor - produto.desconto)
            });
        }

        // ATENÇÃO: recalcule o frete no back antes de ir para produção
        if (dados.shipping?.price > 0) {
            items.push({
                id: "frete",
                title: `Frete - ${dados.shipping.name}`,
                quantity: 1,
                currency_id: "BRL",
                unit_price: Number(dados.shipping.price)
            });
        }

        return await new Preference(client).create({
            body: {
                items,
                payer: {
                    email: dados.email,
                    name: dados.nome,
                    surname: dados.sobrenome
                },
                back_urls: {
                    success: "https://iguanajeri.com.br/pagamento/sucesso",
                    failure: "https://iguanajeri.com.br/pagamento/falha",
                    pending: "https://iguanajeri.com.br/pagamento/pendente"
                },
                auto_return: "approved"
            }
        });
    } catch (error) {
        return resposta("error", error.message);
    }
}

export {
    buscarTodos,
    buscarUm,
    criar,
    editar,
    deletar,
    criarImagem,
    buscarTodasImagens,
    deletarImagem,
    pesquisa,
    criarPreferencia
};