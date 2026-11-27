import type { ObscurityLevel } from './types';

export interface CuratorPresetDefinition {
  presetKey: string;
  slug: string;
  name: string;
  subtitle: string;
  manifesto: string;
  referenceWorks: string;
  avoidNotes: string;
  obscurityLevel: ObscurityLevel;
  affinityTags: string[];
}

export const CURATOR_PRESETS: readonly CuratorPresetDefinition[] = [
  {
    presetKey: 'new-european-extremism',
    slug: 'new-european-extremism',
    name: 'Novo Extremismo Europeu',
    subtitle: 'Transgressão formal, fisicalidade radical e tensão moral sem concessões',
    manifesto:
      'Curadoria voltada ao cinema europeu de fronteira que investiga o corpo, o trauma, o desejo e a violência psicológica sem anestesia narrativa. Priorize obras autorais de atmosfera sufocante, montagem incisiva e rigor estético onde o desconforto nasce da forma cinematográfica e do enfrentamento moral, nunca do choque gratuito.',
    referenceWorks:
      'Gaspar Noé (Irreversível, Clímax), Claire Denis (Beau Travail, Trouble Every Day), Catherine Breillat (Romance, À Minha Irmã), Pascal Laugier (Martyrs), Julia Ducournau (Raw, Titane), Michael Haneke (Funny Games, A Professora de Piano), Bruno Dumont (A Humanidade, Twentynine Palms)',
    avoidNotes:
      'Evite terror comercial hollywoodiano, slashers formulaicos, gore gratuito sem densidade autoral, comédias irônicas e dramas conciliadores com redenção fácil.',
    obscurityLevel: 'cult',
    affinityTags: ['Extremo', 'Transgressor', 'Europeu'],
  },
  {
    presetKey: 'sensory-hypnotic',
    slug: 'sensory-hypnotic',
    name: 'Cinema Sensorial & Hipnótico',
    subtitle: 'Transe visual, tempo dilatado, textura tátil e paisagens sonoras alucinógenas',
    manifesto:
      'Curadoria dedicada a filmes em que luz, cor, som e duração constroem um estado alterado de percepção. Busque obras atmosféricas, oníricas e contemplativas que privilegiem a imersão sensorial e a poesia visual sobre a explicação literal, conduzindo o espectador por fluxos hipnóticos de memória, mistério e estranhamento.',
    referenceWorks:
      'Apichatpong Weerasethakul (Tio Boonmee, Memória), Panos Cosmatos (Mandy, Além do Arco-Íris Negro), Nicolas Winding Refn (Drive, Demônio de Neon), Jonathan Glazer (Sob a Pele), Leos Carax (Holy Motors), Bi Gan (Longa Jornada Noite Adentro), Andrei Tarkovsky (Stalker, O Espelho)',
    avoidNotes:
      'Evite decupagem televisiva convencional, diálogos expositivos em excesso, montagem frenética de ação genérica e humor cínico.',
    obscurityLevel: 'cult',
    affinityTags: ['Sensorial', 'Hipnótico', 'Alucinógeno'],
  },
  {
    presetKey: 'nihilist-post-horror',
    slug: 'nihilist-post-horror',
    name: 'Terror Niilista & Post-Horror',
    subtitle: 'Desolação existencial, horror psicológico, luto sombrio e fatalismo inquietante',
    manifesto:
      'Curadoria focada no horror autoral contemporâneo e moderno em que o medo emerge do luto, do isolamento, da culpa e do colapso espiritual. Privilegie atmosferas opressivas, ambiguidade temática, construção paciente do pavor e desfechos desoladores que permanecem reverberando após os créditos finais.',
    referenceWorks:
      'Ari Aster (Hereditário, Midsommar), Robert Eggers (A Bruxa, O Farol), Lars von Trier (Anticristo, A Casa que Jack Construiu), Kiyoshi Kurosawa (Pulse, Cure), Andrzej Żuławski (Possessão), Yorgos Lanthimos (O Sacrifício do Cervo Sagrado), Oz Perkins (A Enviada do Mal, Longlegs)',
    avoidNotes:
      'Evite sustos fáceis baseados apenas em volume sonoro, franquias desgastadas, paródias metalinguísticas e finais consoladores.',
    obscurityLevel: 'balanced',
    affinityTags: ['Niilista', 'Post-Horror', 'Perturbador'],
  },
  {
    presetKey: 'catalog-dialogue',
    slug: 'catalog-dialogue',
    name: 'Acervo em Diálogo',
    subtitle: 'Pontes autorais inesperadas tecidas a partir dos filmes mais amados do seu acervo',
    manifesto:
      'Curadoria transversal que lê os filmes marcados como Amei e as tags recorrentes da cinemateca para descobrir afinidades subterrâneas entre épocas, geografias e escolas estéticas. Proponha diálogos surpreendentes, revelando precursores esquecidos, herdeiros espirituais e contrapontos precisos que ampliem o repertório pessoal.',
    referenceWorks:
      'Diálogo vivo com as obras Amei do acervo, cruzando movimentos de vanguarda, cinema moderno europeu, novo cinema asiático, ensaios fílmicos e clássicos restaurados de cinemateca',
    avoidNotes:
      'Evite recomendações óbvias de algoritmo genérico, duplicatas de filmes já presentes no acervo e escolhas desconectadas das obsessões temáticas reais da coleção.',
    obscurityLevel: 'balanced',
    affinityTags: ['Curadoria', 'Autoral'],
  },
];

export function getCuratorPresetByKey(presetKey: string): CuratorPresetDefinition | undefined {
  return CURATOR_PRESETS.find((preset) => preset.presetKey === presetKey);
}
