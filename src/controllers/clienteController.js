import { prisma } from "../utils/index.js";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";

async function buscarTodos() {
    try {
        return await prisma.cliente.findMany({
            include: {
                favoritos: {
                    include: {
                        produto: {
                            include: {
                                produto_imagem: true
                            }
                        }
                    }
                }
            }
        })
    } catch (error) {
        return {
            tipo: "error",
            mensagem: error.message
        }
    }
}

async function buscarUm(id) {
    try {
        let req = await prisma.cliente.findFirst({
            where: {
                id: Number(id)
            },
            include: {
                favoritos: {
                    include: {
                        produto: {
                            include: {
                                produto_imagem: true
                            }
                        }
                    }
                }
            }
        })
        if (req) {
            return {
                tipo: "error",
                mensagem: "Registro não encontrado."
            }
        }
    } catch (error) {
        return {
            tipo: "error",
            mensagem: error.message
        }
    }
}

async function criar(dados) {
    try {
        let senhaSegura = await bcrypt.hash(dados.senha, 10);
        dados = { ...dados, senha: senhaSegura };
        let req = await prisma.cliente.create({
            data: dados
        })
        if (req) {
            return {
                tipo: "success",
                mensagem: "Registro criado com sucesso!"
            }
        }

        return {
            tipo: "warning",
            mensagem: "Falha ao criar."
        }

    } catch (error) {
        return {
            tipo: "error",
            mensagem: error.message
        }
    }
}

async function editar(dados, id) {
    try {
        if (dados.senha) {
            let senhaSegura = await bcrypt.hash(dados.senha, 10);
            dados = { ...dados, senha: senhaSegura };
        }
        let req = await prisma.cliente.update({
            where: {
                id: Number(id)
            },
            data: dados
        })
        if (req) {
            return {
                tipo: "success",
                mensagem: "Registro editado com sucesso!"
            }
        }
    } catch (error) {
        return {
            tipo: "error",
            mensagem: error.message
        }
    }
}

async function deletar(id) {
    try {
        let req = await prisma.cliente.delete({
            where: {
                id: Number(id)
            }
        })
        if (req) {
            return {
                tipo: "success",
                mensagem: "Registro deletado com sucesso!"
            }
        }
    } catch (error) {
        if (error.code === "P2003") {
            return {
                tipo: "error",
                mensagem:
                    "Não é possível excluir este registro, pois está sendo utilizado.",
            };
        }
        return {
            tipo: "error",
            mensagem: error.message
        }
    }
}

async function login(dados) {
    try {
        let clienteExiste = await prisma.cliente.findFirst({
            where: {
                email: dados.email
            },
            include: {
                niveis: true
            }
        })
        if (clienteExiste) {
            let senhaEValida = await bcrypt.compare(dados.senha, clienteExiste.senha);
            if (senhaEValida) {
                let token = jwt.sign({ usuario: clienteExiste }, process.env.JWT, { expiresIn: "1h" });
                return {
                    usuario: clienteExiste,
                    token
                };
            }
            return {
                tipo: "warning",
                mensagem: "email ou senha inválido"
            }
        }
        return {
            tipo: "warning",
            mensagem: "email ou senha inválido"
        }
    } catch (error) {
        return {
            tipo: "error",
            mensagem: error.message
        }
    }
}

export {
    buscarTodos,
    buscarUm,
    criar,
    editar,
    deletar,
    login
}