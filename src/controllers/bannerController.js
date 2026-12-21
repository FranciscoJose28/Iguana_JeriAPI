import { prisma } from "../utils/index.js";
import { formidable } from "formidable";
import { randomUUID } from "crypto";
import path from "path";
import fs from "fs/promises";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const EXTENSOES = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/webp": ".webp"
};

// função, para ler o .env somente depois que ele já foi carregado
const pastaBanners = () =>
    path.join(process.env.UPLOAD_DIR || path.join(__dirname, "../uploads"), "banners");

const resposta = (tipo, mensagem) => ({ tipo, mensagem });

async function removerImagem(url) {
    if (!url) return;
    const arquivo = path.join(pastaBanners(), path.basename(url));
    await fs.rm(arquivo, { force: true }).catch(console.error);
}

// lê o formulário, valida e salva a imagem
async function receberImagem(req) {
    const form = formidable({ maxFileSize: 5 * 1024 * 1024 }); // 5 MB
    const [fields, files] = await form.parse(req);
    const arquivo = files.imagem?.[0];

    if (!arquivo) return { aviso: "O arquivo é obrigatório" };

    try {
        const extensao = EXTENSOES[arquivo.mimetype];
        if (!extensao) return { aviso: "O arquivo precisa ser do tipo PNG, JPG ou WEBP" };

        const nome = `${randomUUID()}${extensao}`;
        await fs.mkdir(pastaBanners(), { recursive: true });
        await fs.copyFile(arquivo.filepath, path.join(pastaBanners(), nome));

        const base = process.env.PUBLIC_URL || `${req.protocol}://${req.get("host")}`;

        return {
            link: fields.link?.[0] ?? "",
            imagem: `${base}/uploads/banners/${nome}`
        };
    } finally {
        await fs.rm(arquivo.filepath, { force: true }).catch(console.error);
    }
}

async function buscarTodos() {
    try {
        return await prisma.banners.findMany();
    } catch (error) {
        return resposta("error", error.message);
    }
}

async function buscarUm(id) {
    try {
        const banner = await prisma.banners.findFirst({ where: { id: Number(id) } });
        return banner ?? resposta("error", "Registro não encontrado.");
    } catch (error) {
        return resposta("error", error.message);
    }
}

async function criar(req) {
    let imagem;
    try {
        const dados = await receberImagem(req);
        if (dados.aviso) return resposta("warning", dados.aviso);
        imagem = dados.imagem;

        await prisma.banners.create({ data: dados });
        return resposta("success", "Registro criado com sucesso!");
    } catch (error) {
        await removerImagem(imagem); // não deixa arquivo órfão
        return resposta("error", error.message);
    }
}

async function editar(req) {
    let imagem;
    try {
        const id = Number(req.params.id);
        const atual = await prisma.banners.findFirst({ where: { id } });
        if (!atual) return resposta("error", "Registro não encontrado.");

        const dados = await receberImagem(req);
        if (dados.aviso) return resposta("warning", dados.aviso);
        imagem = dados.imagem;

        await prisma.banners.update({ where: { id }, data: dados });
        await removerImagem(atual.imagem); // apaga a imagem antiga

        return resposta("success", "Registro atualizado com sucesso!");
    } catch (error) {
        await removerImagem(imagem);
        return resposta("error", error.message);
    }
}

async function deletar(id) {
    try {
        const banner = await prisma.banners.delete({ where: { id: Number(id) } });
        await removerImagem(banner.imagem);
        return resposta("success", "Registro deletado com sucesso!");
    } catch (error) {
        return resposta("error", error.message);
    }
}

export { buscarTodos, buscarUm, criar, editar, deletar };