import 'server-only';
import { generateText, Output } from 'ai';
import { z } from 'zod';
import { getAiCuratorFallbackModel, getAiCuratorModel } from './env';
import type { CuratorDTO, CuratorDraftDTO } from './types';

export class AiCuratorError extends Error {
  constructor(message = 'Serviço de curadoria indisponível no momento.') {
    super(message);
    this.name = 'AiCuratorError';
  }
}

const candidateSchema = z.object({
  title: z.string().min(1).max(200),
  originalTitle: z.string().max(200).nullable(),
  releaseYear: z.number().int().min(1888).max(2100),
  director: z.string().min(1).max(160),
  rationale: z.string().min(10).max(500),
  affinityNote: z.string().min(10).max(400),
  intensityWarning: z.string().min(4).max(300),
});

const dossierGenerationSchema = z.object({
  editorialIntro: z.string().min(20).max(600),
  candidates: z.array(candidateSchema).min(5).max(8),
});

const curatorDraftSchema = z.object({
  name: z.string().min(2).max(120),
  subtitle: z.string().min(4).max(200),
  manifesto: z.string().min(20).max(1800),
  referenceWorks: z.string().min(4).max(1000),
  avoidNotes: z.string().min(4).max(1000),
  obscurityLevel: z.enum(['balanced', 'cult', 'underground']),
  affinityTags: z.array(z.string().min(1).max(32)).min(1).max(5),
});

export type GeneratedDossierCandidate = z.infer<typeof candidateSchema>;

export interface CatalogTasteContext {
  loved: string[];
  liked: string[];
  disliked: string[];
  wantToWatch: string[];
  topTags: string[];
}

export interface GenerateDossierCandidatesParams {
  curator: CuratorDTO;
  catalogContext: CatalogTasteContext;
  exclusions: string[];
  moodNote: string | null;
  previousPicks: string[];
}

export interface GenerateDossierCandidatesResult {
  editorialIntro: string;
  candidates: GeneratedDossierCandidate[];
  modelUsed: string;
}

const OBSCURITY_GUIDANCE: Record<CuratorDTO['obscurityLevel'], string> = {
  balanced:
    'Equilibrado: combine clássicos modernos essenciais e obras autorais reconhecidas com descobertas menos óbvias.',
  cult:
    'Cult: priorize obras autorais de culto, festivais independentes, cinema de fronteira e pérolas fora do circuito comercial.',
  underground:
    'Subterrâneo: mergulhe fundo em filmes raros, experimentais, cinema marginal e obras pouco catalogadas fora do mainstream.',
};

function formatList(items: string[], emptyLabel: string): string {
  if (items.length === 0) {
    return emptyLabel;
  }
  return items.join(' | ');
}

function resolveModelUsed(result: unknown, configuredModel: string): string {
  if (
    typeof result === 'object' &&
    result !== null &&
    'response' in result &&
    typeof (result as { response?: { modelId?: unknown } }).response?.modelId === 'string'
  ) {
    return (result as { response: { modelId: string } }).response.modelId;
  }
  return configuredModel;
}

export async function generateCuratorDossierCandidates(
  params: GenerateDossierCandidatesParams,
): Promise<GenerateDossierCandidatesResult> {
  const { curator, catalogContext, exclusions, moodNote, previousPicks } = params;
  const primaryModel = getAiCuratorModel();
  const fallbackModel = getAiCuratorFallbackModel();

  const isCatalogDialogue = curator.presetKey === 'catalog-dialogue';
  const catalogDialogueNote =
    isCatalogDialogue && catalogContext.loved.length === 0
      ? 'Nota especial: o acervo ainda não possui filmes marcados como "Amei"; use os filmes em "Gostei", "Quero ver", tags e o manifesto como ponto de partida.'
      : '';

  const system = [
    'Você é um programador e curador de cinemateca contemporânea escrevendo em português do Brasil.',
    'Seu tom é editorial, preciso, cinéfilo e conciso — nunca promocional, nunca genérico, sem emojis.',
    'Recomende exclusivamente filmes reais existentes e verificáveis no TMDB, com título original e ano de lançamento exatos.',
    'NUNCA sugira nenhum filme presente na lista de exclusão (acervo atual, dispensados ou levas recentes).',
    'Responda estritamente no schema estruturado solicitado, sugerindo 7 candidatos distintos para permitir verificação rigorosa.',
  ].join(' ');

  const prompt = [
    `CURADOR: ${curator.name}`,
    `LINHA EDITORIAL: ${curator.subtitle}`,
    `MANIFESTO: ${curator.manifesto}`,
    `DIRETORES E FILMES-FAROL: ${curator.referenceWorks || 'Nenhum especificado'}`,
    `O QUE EVITAR: ${curator.avoidNotes || 'Nenhuma restrição extra'}`,
    `NÍVEL DE OBSCURIDADE: ${OBSCURITY_GUIDANCE[curator.obscurityLevel]}`,
    `TAGS DE AFINIDADE: ${curator.affinityTags.join(', ') || 'Autoral'}`,
    catalogDialogueNote,
    '',
    'CALIBRAGEM COM O ACERVO DO USUÁRIO:',
    `- Filmes que Amei: ${formatList(catalogContext.loved, 'Nenhum ainda')}`,
    `- Filmes que Gostei: ${formatList(catalogContext.liked, 'Nenhum ainda')}`,
    `- Filmes que Não gostei (evitar estética semelhante): ${formatList(catalogContext.disliked, 'Nenhum')}`,
    `- Na lista Quero ver: ${formatList(catalogContext.wantToWatch, 'Nenhum')}`,
    `- Tags recorrentes: ${formatList(catalogContext.topTags, 'Nenhuma')}`,
    '',
    `PEDIDO / HUMOR ATUAL: ${moodNote?.trim() ? moodNote.trim() : 'Nenhum ajuste específico; siga o manifesto do curador.'}`,
    `SUGESTÕES RECENTES DESTE CURADOR (NÃO REPETIR): ${formatList(previousPicks, 'Nenhuma')}`,
    `LISTA DE EXCLUSÃO ABSOLUTA (JÁ NO ACERVO OU DISPENSADOS — NUNCA SUGERIR): ${formatList(exclusions, 'Vazia')}`,
    '',
    'Gere:',
    '1. editorialIntro: um parágrafo curto (2 a 3 frases) apresentando esta leva editorial.',
    '2. candidates: 7 filmes reais distintos, ordenados do mais aderente ao mais ousado. Em cada filme informe:',
    '   - title (título em português ou mais conhecido no Brasil)',
    '   - originalTitle (título original exato para conferência no TMDB)',
    '   - releaseYear (ano de lançamento)',
    '   - director (diretor principal)',
    '   - rationale (por que este filme pertence a esta sessão, 1 a 2 frases)',
    '   - affinityNote (como conversa com o acervo ou manifesto, 1 frase)',
    '   - intensityWarning (aviso objetivo de conteúdo/clima/ritmo, 1 frase curta)',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const result = await generateText({
      model: primaryModel,
      system,
      prompt,
      output: Output.object({
        schema: dossierGenerationSchema,
      }),
      providerOptions:
        fallbackModel && fallbackModel !== primaryModel
          ? {
              gateway: {
                models: [fallbackModel],
              },
            }
          : undefined,
    });

    const parsed = result.output;
    if (!parsed || !Array.isArray(parsed.candidates) || parsed.candidates.length === 0) {
      throw new AiCuratorError('O curador não retornou recomendações válidas.');
    }

    return {
      editorialIntro: parsed.editorialIntro.trim(),
      candidates: parsed.candidates,
      modelUsed: resolveModelUsed(result, primaryModel),
    };
  } catch (error) {
    if (error instanceof AiCuratorError) {
      throw error;
    }
    throw new AiCuratorError('Não foi possível gerar o dossiê curatorial no momento.');
  }
}

export async function draftCuratorProfileFromPrompt(brief: string): Promise<CuratorDraftDTO> {
  const trimmed = brief.trim();
  if (!trimmed) {
    throw new AiCuratorError('Descreva em uma frase o perfil desejado para o curador.');
  }

  const primaryModel = getAiCuratorModel();
  const fallbackModel = getAiCuratorFallbackModel();

  const system = [
    'Você é um editor-chefe de cinemateca criando fichas de curadores especializados em português do Brasil.',
    'Escreva com precisão crítica, sobriedade editorial e repertório cinematográfico autêntico, sem emojis nem clichês de marketing.',
  ].join(' ');

  const prompt = [
    `Crie uma ficha curatorial completa a partir desta intenção do usuário: "${trimmed}"`,
    '',
    'Retorne:',
    '- name: nome curto e evocativo (máx. 60 caracteres)',
    '- subtitle: linha editorial em 1 frase concisa',
    '- manifesto: diretriz curatorial clara (2 a 4 frases)',
    '- referenceWorks: 4 a 6 diretores e filmes-farol separados por vírgula',
    '- avoidNotes: o que este curador deve evitar (1 frase)',
    '- obscurityLevel: "balanced", "cult" ou "underground"',
    '- affinityTags: 2 a 4 tags curtas em português (ex.: "Sensorial", "Noturno")',
  ].join('\n');

  try {
    const result = await generateText({
      model: primaryModel,
      system,
      prompt,
      output: Output.object({
        schema: curatorDraftSchema,
      }),
      providerOptions:
        fallbackModel && fallbackModel !== primaryModel
          ? {
              gateway: {
                models: [fallbackModel],
              },
            }
          : undefined,
    });

    const draft = result.output;
    if (!draft) {
      throw new AiCuratorError('Não foi possível rascunhar o perfil do curador.');
    }

    return {
      name: draft.name.trim(),
      subtitle: draft.subtitle.trim(),
      manifesto: draft.manifesto.trim(),
      referenceWorks: draft.referenceWorks.trim(),
      avoidNotes: draft.avoidNotes.trim(),
      obscurityLevel: draft.obscurityLevel,
      affinityTags: draft.affinityTags.map((t) => t.trim()).filter(Boolean).slice(0, 5),
    };
  } catch (error) {
    if (error instanceof AiCuratorError) {
      throw error;
    }
    throw new AiCuratorError('Não foi possível rascunhar o perfil do curador no momento.');
  }
}
