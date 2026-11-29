import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator, type Page, type Route } from '@playwright/test';
import type { MovieDTO, MovieRating, MovieStatus, TagCountDTO, TagDTO } from '../../src/lib/types';

// Local Phase 2 contracts matching PROJECT.md (allows typecheck before M1 merges)
type ObscurityLevel = 'balanced' | 'cult' | 'underground';
type DossierItemActionStatus = 'pending' | 'added' | 'dismissed';

interface CuratorDTO {
  id: string;
  slug: string;
  name: string;
  subtitle: string;
  manifesto: string;
  referenceWorks: string;
  avoidNotes: string;
  obscurityLevel: ObscurityLevel;
  affinityTags: string[];
  isPreset: boolean;
  presetKey: string | null;
  createdAt: string;
  updatedAt: string;
}

interface CuratorInput {
  name: string;
  subtitle: string;
  manifesto: string;
  referenceWorks?: string;
  avoidNotes?: string;
  obscurityLevel: ObscurityLevel;
  affinityTags?: string[];
}

interface CuratorDraftDTO {
  name: string;
  subtitle: string;
  manifesto: string;
  referenceWorks: string;
  avoidNotes: string;
  obscurityLevel: ObscurityLevel;
  affinityTags: string[];
}

interface DossierItemDTO {
  id: string;
  dossierId: string;
  position: number;
  tmdbId: number;
  title: string;
  originalTitle: string | null;
  director: string | null;
  releaseYear: number | null;
  overview: string | null;
  posterUrl: string | null;
  originalLanguage: string | null;
  rationale: string;
  affinityNote: string;
  intensityWarning: string;
  actionStatus: DossierItemActionStatus;
  addedMovieId: string | null;
  createdAt: string;
}

interface DossierDTO {
  id: string;
  curatorId: string;
  moodNote: string | null;
  parentDossierId: string | null;
  editorialIntro: string;
  modelUsed: string;
  createdAt: string;
  items: DossierItemDTO[];
}

interface DismissalRecord {
  tmdbId: number;
  title: string;
  curatorId: string;
}

interface FilmPoolEntry {
  tmdbId: number;
  title: string;
  originalTitle: string | null;
  director: string;
  releaseYear: number;
  overview: string;
  posterUrl: string | null;
  originalLanguage: string;
  rationale: string;
  affinityNote: string;
  intensityWarning: string;
}

interface MockFault {
  status: 401 | 429 | 502;
  error: string;
}

interface SetupCuradoriaMocksOptions {
  initialDossiersByCuratorId?: Record<string, DossierDTO[]>;
  customFilmPool?: FilmPoolEntry[];
}

interface MockControls {
  getCurators: () => CuratorDTO[];
  getMovies: () => MovieDTO[];
  getDismissals: () => DismissalRecord[];
  getDossiers: (curatorId: string) => DossierDTO[];
  failNextDossierWith: (status: 401 | 429 | 502, error?: string) => void;
  failNextDraftWith: (status: 401 | 429 | 502, error?: string) => void;
  failNextDossierReadWith: (status: 401) => void;
  clearDossiersForCurator: (curatorId: string) => void;
  lastRequests: {
    createDossierPayloads: Array<{
      curatorId: string;
      moodNote?: string | null;
      parentDossierId?: string | null;
    }>;
    createCuratorPayloads: Array<Record<string, unknown>>;
    patchCuratorPayloads: Array<{ id: string; body: Record<string, unknown> }>;
    draftPayloads: Array<{ prompt: string }>;
    addItemIds: string[];
    dismissItemIds: string[];
    deleteCuratorIds: string[];
  };
}

const TEST_PIN = '2468';
const SAMPLE_PNG = fs.readFileSync(path.resolve(__dirname, '../../public/icons/icon-192.png'));

const PRESET_IDS = {
  newEuropeanExtremism: '10000000-0000-4000-8000-000000000001',
  sensoryHypnotic: '10000000-0000-4000-8000-000000000002',
  nihilistPostHorror: '10000000-0000-4000-8000-000000000003',
  catalogDialogue: '10000000-0000-4000-8000-000000000004',
} as const;

function slugify(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function makeUuid(prefix: string, seq: number): string {
  const tail = String(seq).padStart(12, '0');
  return `${prefix}-0000-4000-8000-${tail}`;
}

function createInitialMovies(): MovieDTO[] {
  const now = '2026-11-26T12:00:00.000Z';
  return [
    {
      id: '11111111-1111-4111-8111-111111111111',
      tmdbId: 496243,
      source: 'tmdb',
      title: 'Parasita',
      originalTitle: '기생충',
      director: 'Bong Joon-ho',
      releaseYear: 2019,
      overview: 'Toda a família de Ki-taek está desempregada e vive em um porão apertado.',
      posterUrl: 'https://image.tmdb.org/t/p/w500/parasite.jpg',
      originalLanguage: 'ko',
      status: 'watched',
      rating: 'loved',
      tags: [{ id: 'tag-cannes', name: 'Cannes', slug: 'cannes' }],
      watchedAt: now,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: '22222222-2222-4222-8222-222222222222',
      tmdbId: 758866,
      source: 'tmdb',
      title: 'Drive My Car',
      originalTitle: 'ドライブ・マイ・カー',
      director: 'Ryusuke Hamaguchi',
      releaseYear: 2021,
      overview: 'Um diretor de teatro aceita encenar Tio Vânia em Hiroshima.',
      posterUrl: 'https://image.tmdb.org/t/p/w500/drivemycar.jpg',
      originalLanguage: 'ja',
      status: 'want_to_watch',
      rating: null,
      tags: [{ id: 'tag-cannes', name: 'Cannes', slug: 'cannes' }],
      watchedAt: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: '33333333-3333-4333-8333-333333333333',
      tmdbId: null,
      source: 'manual',
      title: 'Aftersun',
      originalTitle: null,
      director: 'Charlotte Wells',
      releaseYear: 2022,
      overview: 'Sophie relembra as férias de verão passadas com seu pai vinte anos atrás.',
      posterUrl: null,
      originalLanguage: null,
      status: 'want_to_watch',
      rating: null,
      tags: [{ id: 'tag-sensorial', name: 'Sensorial', slug: 'sensorial' }],
      watchedAt: null,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function buildTagCounts(movies: MovieDTO[]): TagCountDTO[] {
  const counts = new Map<string, TagCountDTO>();
  for (const movie of movies) {
    for (const tag of movie.tags) {
      const existing = counts.get(tag.slug);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(tag.slug, { id: tag.id, name: tag.name, slug: tag.slug, count: 1 });
      }
    }
  }
  return Array.from(counts.values()).sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name),
  );
}

function createCanonicalPresets(): CuratorDTO[] {
  const now = '2026-11-26T10:00:00.000Z';
  return [
    {
      id: PRESET_IDS.newEuropeanExtremism,
      slug: 'new-european-extremism',
      name: 'Novo Extremismo Europeu',
      subtitle: 'New French Extremity e fronteiras radicais',
      manifesto:
        'Investiga obras europeias que confrontam corpo, desejo, alienação e violência moral sem concessões conciliatórias.',
      referenceWorks:
        'Gaspar Noé, Claire Denis, Catherine Breillat, Pascal Laugier, Julia Ducournau, Michael Haneke, Bruno Dumont',
      avoidNotes: 'Terror comercial de susto fácil e paródias autoconscientes.',
      obscurityLevel: 'cult',
      affinityTags: ['Extremo', 'Transgressor', 'Europeu'],
      isPreset: true,
      presetKey: 'new-european-extremism',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: PRESET_IDS.sensoryHypnotic,
      slug: 'sensory-hypnotic',
      name: 'Cinema Sensorial & Hipnótico',
      subtitle: 'Cinema tátil, alucinógeno e atmosférico',
      manifesto:
        'Privilegia ritmo hipnótico, textura sonora, luz saturada e tempo dilatado acima da exposição convencional.',
      referenceWorks:
        'Apichatpong Weerasethakul, Panos Cosmatos, Nicolas Winding Refn, Jonathan Glazer, Leos Carax, Bi Gan, Andrei Tarkovsky',
      avoidNotes: 'Montagem frenética publicitária e diálogos expositivos contínuos.',
      obscurityLevel: 'cult',
      affinityTags: ['Sensorial', 'Hipnótico', 'Alucinógeno'],
      isPreset: true,
      presetKey: 'sensory-hypnotic',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: PRESET_IDS.nihilistPostHorror,
      slug: 'nihilist-post-horror',
      name: 'Terror Niilista & Post-Horror',
      subtitle: 'Terror elevado, desolação e horror psicológico',
      manifesto:
        'Foca no terror atmosférico de luto, paranoia, ruptura familiar e fatalismo cósmico com rigor formal.',
      referenceWorks:
        'Ari Aster, Robert Eggers, Lars von Trier, Kiyoshi Kurosawa, Andrzej Zulawski, Yorgos Lanthimos, Oz Perkins',
      avoidNotes: 'Slashers formuláicos e franquias de estúdio com resolução edificante.',
      obscurityLevel: 'balanced',
      affinityTags: ['Niilista', 'Post-Horror', 'Perturbador'],
      isPreset: true,
      presetKey: 'nihilist-post-horror',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: PRESET_IDS.catalogDialogue,
      slug: 'catalog-dialogue',
      name: 'Acervo em Diálogo',
      subtitle: 'Pontes autorais a partir dos seus filmes Amei',
      manifesto:
        'Lê o núcleo mais amado do acervo e propõe contrapontos inesperados entre geografias, décadas e temperaturas formais.',
      referenceWorks: 'Bong Joon-ho, Ryusuke Hamaguchi, Charlotte Wells, Edward Yang, Céline Sciamma',
      avoidNotes: 'Repetições óbvias de algoritmo e títulos já arquivados.',
      obscurityLevel: 'balanced',
      affinityTags: ['Curadoria', 'Autoral'],
      isPreset: true,
      presetKey: 'catalog-dialogue',
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function createFilmPool(): FilmPoolEntry[] {
  return [
    {
      tmdbId: 34647,
      title: 'Enter the Void',
      originalTitle: 'Enter the Void',
      director: 'Gaspar Noé',
      releaseYear: 2009,
      overview: 'Uma travessia psicodélica em primeira pessoa pelas luzes de neon de Tóquio.',
      posterUrl: 'https://image.tmdb.org/t/p/w500/enterthevoid.jpg',
      originalLanguage: 'en',
      rationale: 'Câmera desencarnada e pulsação luminosa que dissolvem fronteiras perceptivas.',
      affinityNote: 'Dialoga diretamente com estética tátil e imersão noturna sem explicações.',
      intensityWarning: 'Luzes estroboscópicas intensas, uso de drogas e trauma visceral.',
    },
    {
      tmdbId: 9589,
      title: 'Bom Trabalho',
      originalTitle: 'Beau Travail',
      director: 'Claire Denis',
      releaseYear: 1999,
      overview: 'No Djibouti, rituais militares masculinos revelam obsessão e inveja latentes.',
      posterUrl: 'https://image.tmdb.org/t/p/w500/beautravail.jpg',
      originalLanguage: 'fr',
      rationale: 'Coreografia física rigorosa filmada sob sol implacável e silêncios cortantes.',
      affinityNote: 'Exemplifica o cinema corporal europeu em chave elíptica.',
      intensityWarning: 'Tensão psicológica contida e desfecho de autodestruição.',
    },
    {
      tmdbId: 424783,
      title: 'Mandy',
      originalTitle: 'Mandy',
      director: 'Panos Cosmatos',
      releaseYear: 2018,
      overview: 'Na floresta de 1983, um lenhador enfrenta um culto apocalíptico após uma perda brutal.',
      posterUrl: 'https://image.tmdb.org/t/p/w500/mandy.jpg',
      originalLanguage: 'en',
      rationale: 'Ópera sintética em carmim e néon que transforma vingança em transe hipnótico.',
      affinityNote: 'Combina atmosfera alucinógena com trilha eletrônica grave e cadência ritual.',
      intensityWarning: 'Violência estilizada extrema e imagens psicodélicas intensas.',
    },
    {
      tmdbId: 9702,
      title: 'Cura',
      originalTitle: 'キュア',
      director: 'Kiyoshi Kurosawa',
      releaseYear: 1997,
      overview: 'Um detetive investiga homicídios idênticos cometidos por pessoas comuns hipnotizadas.',
      posterUrl: 'https://image.tmdb.org/t/p/w500/cure.jpg',
      originalLanguage: 'ja',
      rationale: 'Terror metafísico construído em planos fixos, ruído ambiente e contágio moral.',
      affinityNote: 'Equilibra investigação policial seca com niilismo atmosférico.',
      intensityWarning: 'Horror psicológico perturbador e violência fria.',
    },
    {
      tmdbId: 1396,
      title: 'Possessão',
      originalTitle: 'Possession',
      director: 'Andrzej Zulawski',
      releaseYear: 1981,
      overview: 'Em Berlim Ocidental, uma separação degenera em delírio físico e metafísico.',
      posterUrl: 'https://image.tmdb.org/t/p/w500/possession.jpg',
      originalLanguage: 'en',
      rationale: 'Histeria coreografada e arquitetura claustrofóbica levadas ao limite do corpo.',
      affinityNote: 'Marco radical entre o drama de ruptura e o horror corporal.',
      intensityWarning: 'Automutilação, colapsos emocionais extremos e terror visceral.',
    },
    {
      tmdbId: 491283,
      title: 'Longa Jornada Noite Adentro',
      originalTitle: '地球最后的夜晚',
      director: 'Bi Gan',
      releaseYear: 2018,
      overview: 'Um homem retorna a Kaili perseguindo memórias fragmentadas de uma mulher misteriosa.',
      posterUrl: 'https://image.tmdb.org/t/p/w500/longdaysjourney.jpg',
      originalLanguage: 'zh',
      rationale: 'Plano-sequência noturno em estado de sonho entre ruínas úmidas e cinema de bairro.',
      affinityNote: 'Ponte direta com o tempo dilatado e memória sensorial do seu acervo.',
      intensityWarning: 'Ritmo contemplativo lento e melancolia persistente.',
    },
    {
      tmdbId: 9549,
      title: 'Mártires',
      originalTitle: 'Martyrs',
      director: 'Pascal Laugier',
      releaseYear: 2008,
      overview: 'Duas jovens confrontam os segredos de uma sociedade clandestina obcecada pela transcendência.',
      posterUrl: 'https://image.tmdb.org/t/p/w500/martyrs.jpg',
      originalLanguage: 'fr',
      rationale: 'Deslocamento implacável do thriller de vingança para o martírio filosófico.',
      affinityNote: 'Pedra fundamental do extremismo francês do século XXI.',
      intensityWarning: 'Tortura gráfica extrema e sofrimento físico prolongado.',
    },
    {
      tmdbId: 97370,
      title: 'Sob a Pele',
      originalTitle: 'Under the Skin',
      director: 'Jonathan Glazer',
      releaseYear: 2013,
      overview: 'Uma entidade percorre a Escócia noturna atraindo homens solitários para um abismo escuro.',
      posterUrl: 'https://image.tmdb.org/t/p/w500/undertheskin.jpg',
      originalLanguage: 'en',
      rationale: 'Olhar alienígena clínico sustentado por micro-tons de cordas e neblina urbana.',
      affinityNote: 'Une rigor formal minimalista a uma hipnose tátil inesquecível.',
      intensityWarning: 'Solidão opressiva, nudez e cenas perturbadoras de afogamento.',
    },
    {
      tmdbId: 48231,
      title: 'Tio Boonmee, Que Pode Recordar Suas Vidas Passadas',
      originalTitle: 'ลุงบุญมีระลึกชาติ',
      director: 'Apichatpong Weerasethakul',
      releaseYear: 2010,
      overview: 'Nos seus últimos dias no campo tailandês, Boonmee recebe visitas de espíritos familiares.',
      posterUrl: 'https://image.tmdb.org/t/p/w500/uncleboonmee.jpg',
      originalLanguage: 'th',
      rationale: 'Convivência serena entre selva noturna, memória animista e cinema como aparição.',
      affinityNote: 'Contraponto contemplativo à cadência sensorial de Palma de Ouro.',
      intensityWarning: 'Imaginário fantasmagórico tranquilo e temática de morte.',
    },
    {
      tmdbId: 7491,
      title: 'Violência Gratuita',
      originalTitle: 'Funny Games',
      director: 'Michael Haneke',
      releaseYear: 1997,
      overview: 'Dois jovens polidos invadem a casa de férias de uma família burguesa austríaca.',
      posterUrl: 'https://image.tmdb.org/t/p/w500/funnygames.jpg',
      originalLanguage: 'de',
      rationale: 'Dissecção metalinguística da cumplicidade do espectador diante da crueldade.',
      affinityNote: 'Rigor cirúrgico europeu contra a catarse fácil.',
      intensityWarning: 'Crueldade psicológica implacável e quebra da quarta parede.',
    },
    {
      tmdbId: 630240,
      title: 'Titane',
      originalTitle: 'Titane',
      director: 'Julia Ducournau',
      releaseYear: 2021,
      overview: 'Após uma série de crimes, uma dançarina assume a identidade de um menino desaparecido.',
      posterUrl: 'https://image.tmdb.org/t/p/w500/titane.jpg',
      originalLanguage: 'fr',
      rationale: 'Mutação corpórea, metal e ternura monstruosa sob neon industrial.',
      affinityNote: 'Conecta Cannes contemporâneo ao extremismo corporal de ponta.',
      intensityWarning: 'Horror corporal gráfico e violência abrupta.',
    },
    {
      tmdbId: 28874,
      title: 'Um Dia de Verão',
      originalTitle: '牯嶺街少年殺人事件',
      director: 'Edward Yang',
      releaseYear: 1991,
      overview: 'Em Taipei de 1960, adolescentes navegam repressão política, gangues e primeiro amor.',
      posterUrl: 'https://image.tmdb.org/t/p/w500/abrightersummerday.jpg',
      originalLanguage: 'zh',
      rationale: 'Arquitetura épica de enquadramentos noturnos que ilumina tensões sociais invisíveis.',
      affinityNote: 'Diálogo autoral profundo com o olhar social e dramático do acervo.',
      intensityWarning: 'Duração extensa e violência juvenil realista.',
    },
    {
      tmdbId: 10312,
      title: 'Anticristo',
      originalTitle: 'Antichrist',
      director: 'Lars von Trier',
      releaseYear: 2009,
      overview: 'Um casal em luto se isola numa cabana na floresta chamada Éden.',
      posterUrl: 'https://image.tmdb.org/t/p/w500/antichrist.jpg',
      originalLanguage: 'en',
      rationale: 'Prólogo operístico e descenso naturalista ao niilismo do luto.',
      affinityNote: 'Saturação estética entre horror psicológico e tragédia de câmara.',
      intensityWarning: 'Mutilação gráfica, conteúdo sexual explícito e luto extremo.',
    },
    {
      tmdbId: 580175,
      title: 'Druk — Mais uma Rodada',
      originalTitle: 'Druk',
      director: 'Thomas Vinterberg',
      releaseYear: 2020,
      overview: 'Quatro professores testam a hipótese de manter uma taxa constante de álcool no sangue.',
      posterUrl: 'https://image.tmdb.org/t/p/w500/anotherround.jpg',
      originalLanguage: 'da',
      rationale: 'Estudo melancólico e vibrante sobre masculinidade, crise e embriaguez existencial.',
      affinityNote: 'Equilibra humor seco e desespero silencioso com o núcleo do acervo.',
      intensityWarning: 'Alcoolismo severo e temática de perda.',
    },
  ];
}

async function setupCuradoriaMocks(
  page: Page,
  options: SetupCuradoriaMocksOptions = {},
): Promise<MockControls> {
  let movies: MovieDTO[] = createInitialMovies();
  let curators: CuratorDTO[] = createCanonicalPresets();
  const canonicalByPresetKey = new Map<string, CuratorDTO>(
    createCanonicalPresets()
      .filter((c) => Boolean(c.presetKey))
      .map((c) => [c.presetKey!, c]),
  );

  const dossiersByCurator = new Map<string, DossierDTO[]>();
  for (const curator of curators) {
    const seeded = options.initialDossiersByCuratorId?.[curator.id];
    dossiersByCurator.set(curator.id, seeded ? [...seeded] : []);
  }

  const dismissals: DismissalRecord[] = [];
  const filmPool: FilmPoolEntry[] = options.customFilmPool ?? createFilmPool();
  let nextMovieSeq = 10;
  let nextCuratorSeq = 10;
  let nextDossierSeq = 100;
  let nextItemSeq = 1000;

  let pendingDossierFault: MockFault | null = null;
  let pendingDraftFault: MockFault | null = null;
  let pendingDossierReadFault: MockFault | null = null;

  const lastRequests: MockControls['lastRequests'] = {
    createDossierPayloads: [],
    createCuratorPayloads: [],
    patchCuratorPayloads: [],
    draftPayloads: [],
    addItemIds: [],
    dismissItemIds: [],
    deleteCuratorIds: [],
  };

  function findItemContext(itemId: string): {
    curator: CuratorDTO;
    dossier: DossierDTO;
    item: DossierItemDTO;
  } | null {
    for (const [curatorId, list] of dossiersByCurator.entries()) {
      const curator = curators.find((c) => c.id === curatorId);
      if (!curator) continue;
      for (const dossier of list) {
        const item = dossier.items.find((i) => i.id === itemId);
        if (item) {
          return { curator, dossier, item };
        }
      }
    }
    return null;
  }

  // Serve deterministic local PNG for TMDB image URLs so offline tests never hit external CDN
  await page.route('https://image.tmdb.org/**', async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: SAMPLE_PNG,
    });
  });

  // GET/POST /api/curators
  await page.route(/\/api\/curators(\?.*)?$/, async (route: Route) => {
    const req = route.request();
    if (req.method() === 'GET') {
      await route.fulfill({ status: 200, json: { curators } });
      return;
    }

    if (req.method() === 'POST') {
      const body = req.postDataJSON() as Record<string, unknown>;
      lastRequests.createCuratorPayloads.push(body);

      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const subtitle = typeof body.subtitle === 'string' ? body.subtitle.trim() : '';
      const manifesto = typeof body.manifesto === 'string' ? body.manifesto.trim() : '';
      const obscurityLevel = body.obscurityLevel as ObscurityLevel | undefined;

      if (
        !name ||
        !subtitle ||
        !manifesto ||
        (obscurityLevel !== 'balanced' &&
          obscurityLevel !== 'cult' &&
          obscurityLevel !== 'underground')
      ) {
        await route.fulfill({
          status: 400,
          json: { error: 'Preencha nome, subtítulo, manifesto e nível de obscuridade.' },
        });
        return;
      }

      const now = new Date().toISOString();
      const seq = nextCuratorSeq++;
      const baseSlug = slugify(name) || `curador-${seq}`;
      const slug = curators.some((c) => c.slug === baseSlug) ? `${baseSlug}-${seq}` : baseSlug;
      const affinityTags = Array.isArray(body.affinityTags)
        ? body.affinityTags
            .filter((t): t is string => typeof t === 'string')
            .map((t) => t.trim())
            .filter(Boolean)
        : [];

      const created: CuratorDTO = {
        id: makeUuid('20000000', seq),
        slug,
        name,
        subtitle,
        manifesto,
        referenceWorks: typeof body.referenceWorks === 'string' ? body.referenceWorks.trim() : '',
        avoidNotes: typeof body.avoidNotes === 'string' ? body.avoidNotes.trim() : '',
        obscurityLevel,
        affinityTags,
        isPreset: false,
        presetKey: null,
        createdAt: now,
        updatedAt: now,
      };

      curators = [...curators, created];
      dossiersByCurator.set(created.id, []);
      await route.fulfill({ status: 201, json: { curator: created } });
      return;
    }

    await route.fulfill({ status: 405, json: { error: 'Method not allowed' } });
  });

  // POST /api/curators/draft
  await page.route(/\/api\/curators\/draft(\?.*)?$/, async (route: Route) => {
    const req = route.request();
    if (req.method() !== 'POST') {
      await route.fulfill({ status: 405, json: { error: 'Method not allowed' } });
      return;
    }

    if (pendingDraftFault) {
      const fault = pendingDraftFault;
      pendingDraftFault = null;
      await route.fulfill({ status: fault.status, json: { error: fault.error } });
      return;
    }

    const body = req.postDataJSON() as { prompt?: unknown };
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    lastRequests.draftPayloads.push({ prompt });

    if (!prompt) {
      await route.fulfill({
        status: 400,
        json: { error: 'Informe uma frase descrevendo o perfil desejado.' },
      });
      return;
    }

    const draft: CuratorDraftDTO = {
      name: 'Solidão Urbana Japonesa 90s',
      subtitle: 'Asfalto chuvoso, neon frio e derive noturna',
      manifesto: `Curadoria moldada para "${prompt}": retratos minimalistas de isolamento urbano, arquitetura noturna e afetos suspensos.`,
      referenceWorks: 'Kiyoshi Kurosawa, Takeshi Kitano, Shinji Aoyama, Shunji Iwai',
      avoidNotes: 'Melodrama televisivo e humor slapstick.',
      obscurityLevel: 'cult',
      affinityTags: ['Urbano', 'Japonês', 'Melancólico'],
    };

    await route.fulfill({ status: 200, json: { draft } });
  });

  // POST /api/curators/[id]/duplicate
  await page.route(/\/api\/curators\/[^/?]+\/duplicate(\?.*)?$/, async (route: Route) => {
    if (route.request().method() !== 'POST') {
      await route.fulfill({ status: 405, json: { error: 'Method not allowed' } });
      return;
    }
    const parts = new URL(route.request().url()).pathname.split('/');
    const id = parts[parts.length - 2] ?? '';
    const original = curators.find((c) => c.id === id);

    if (!original) {
      await route.fulfill({ status: 404, json: { error: 'Curador não encontrado.' } });
      return;
    }

    const now = new Date().toISOString();
    const seq = nextCuratorSeq++;
    const copyName = `${original.name} (Cópia)`;
    const copy: CuratorDTO = {
      ...original,
      id: makeUuid('20000000', seq),
      slug: `${original.slug}-copia-${seq}`,
      name: copyName,
      isPreset: false,
      presetKey: null,
      createdAt: now,
      updatedAt: now,
    };

    curators = [...curators, copy];
    dossiersByCurator.set(copy.id, []);
    await route.fulfill({ status: 201, json: { curator: copy } });
  });

  // POST /api/curators/[id]/reset
  await page.route(/\/api\/curators\/[^/?]+\/reset(\?.*)?$/, async (route: Route) => {
    if (route.request().method() !== 'POST') {
      await route.fulfill({ status: 405, json: { error: 'Method not allowed' } });
      return;
    }
    const parts = new URL(route.request().url()).pathname.split('/');
    const id = parts[parts.length - 2] ?? '';
    const existing = curators.find((c) => c.id === id);

    if (!existing) {
      await route.fulfill({ status: 404, json: { error: 'Curador não encontrado.' } });
      return;
    }

    if (!existing.isPreset || !existing.presetKey) {
      await route.fulfill({
        status: 400,
        json: { error: 'Apenas curadores padrão podem ser restaurados.' },
      });
      return;
    }

    const canonical = canonicalByPresetKey.get(existing.presetKey);
    if (!canonical) {
      await route.fulfill({ status: 404, json: { error: 'Padrão canônico não encontrado.' } });
      return;
    }

    const restored: CuratorDTO = {
      ...canonical,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
    };

    curators = curators.map((c) => (c.id === id ? restored : c));
    await route.fulfill({ status: 200, json: { curator: restored } });
  });

  // GET / PATCH / DELETE /api/curators/[id] (excluding /api/curators/draft)
  await page.route(/\/api\/curators\/(?!draft(?:$|\?))[^/?]+(\?.*)?$/, async (route: Route) => {
    const req = route.request();
    const id = new URL(req.url()).pathname.split('/').pop() ?? '';
    const idx = curators.findIndex((c) => c.id === id);

    if (idx === -1) {
      await route.fulfill({ status: 404, json: { error: 'Curador não encontrado.' } });
      return;
    }

    const current = curators[idx]!;

    if (req.method() === 'GET') {
      await route.fulfill({ status: 200, json: { curator: current } });
      return;
    }

    if (req.method() === 'PATCH') {
      const body = req.postDataJSON() as Record<string, unknown>;
      lastRequests.patchCuratorPayloads.push({ id, body });

      const nextName =
        body.name !== undefined ? String(body.name).trim() : current.name;
      const nextSubtitle =
        body.subtitle !== undefined ? String(body.subtitle).trim() : current.subtitle;
      const nextManifesto =
        body.manifesto !== undefined ? String(body.manifesto).trim() : current.manifesto;

      if (!nextName || !nextSubtitle || !nextManifesto) {
        await route.fulfill({
          status: 400,
          json: { error: 'Nome, subtítulo e manifesto não podem ficar vazios.' },
        });
        return;
      }

      const nextObscurity =
        body.obscurityLevel === 'balanced' ||
        body.obscurityLevel === 'cult' ||
        body.obscurityLevel === 'underground'
          ? body.obscurityLevel
          : current.obscurityLevel;

      const nextTags = Array.isArray(body.affinityTags)
        ? body.affinityTags
            .filter((t): t is string => typeof t === 'string')
            .map((t) => t.trim())
            .filter(Boolean)
        : current.affinityTags;

      const updated: CuratorDTO = {
        ...current,
        name: nextName,
        subtitle: nextSubtitle,
        manifesto: nextManifesto,
        referenceWorks:
          body.referenceWorks !== undefined
            ? String(body.referenceWorks).trim()
            : current.referenceWorks,
        avoidNotes:
          body.avoidNotes !== undefined ? String(body.avoidNotes).trim() : current.avoidNotes,
        obscurityLevel: nextObscurity,
        affinityTags: nextTags,
        updatedAt: new Date().toISOString(),
      };

      curators = curators.map((c) => (c.id === id ? updated : c));
      await route.fulfill({ status: 200, json: { curator: updated } });
      return;
    }

    if (req.method() === 'DELETE') {
      lastRequests.deleteCuratorIds.push(id);
      if (current.isPreset) {
        await route.fulfill({
          status: 403,
          json: { error: 'Curadores padrão não podem ser excluídos.' },
        });
        return;
      }

      curators = curators.filter((c) => c.id !== id);
      dossiersByCurator.delete(id);
      await route.fulfill({ status: 200, json: { deletedId: id } });
      return;
    }

    await route.fulfill({ status: 405, json: { error: 'Method not allowed' } });
  });

  // GET / POST /api/dossiers
  await page.route(/\/api\/dossiers(\?.*)?$/, async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());

    if (req.method() === 'GET') {
      if (pendingDossierReadFault) {
        const fault = pendingDossierReadFault;
        pendingDossierReadFault = null;
        await route.fulfill({ status: fault.status, json: { error: fault.error } });
        return;
      }

      const curatorId = url.searchParams.get('curatorId')?.trim() ?? '';
      if (!curatorId) {
        await route.fulfill({ status: 400, json: { error: 'curatorId é obrigatório.' } });
        return;
      }

      const curator = curators.find((c) => c.id === curatorId);
      if (!curator) {
        await route.fulfill({ status: 404, json: { error: 'Curador não encontrado.' } });
        return;
      }

      const list = dossiersByCurator.get(curatorId) ?? [];
      await route.fulfill({ status: 200, json: { dossiers: list } });
      return;
    }

    if (req.method() === 'POST') {
      if (pendingDossierFault) {
        const fault = pendingDossierFault;
        pendingDossierFault = null;
        await route.fulfill({ status: fault.status, json: { error: fault.error } });
        return;
      }

      const body = req.postDataJSON() as {
        curatorId?: string;
        moodNote?: string | null;
        parentDossierId?: string | null;
      };

      const curatorId = typeof body.curatorId === 'string' ? body.curatorId.trim() : '';
      const moodNote =
        typeof body.moodNote === 'string' && body.moodNote.trim().length > 0
          ? body.moodNote.trim()
          : null;
      const parentDossierId =
        typeof body.parentDossierId === 'string' && body.parentDossierId.trim().length > 0
          ? body.parentDossierId.trim()
          : null;

      lastRequests.createDossierPayloads.push({
        curatorId,
        moodNote: body.moodNote ?? null,
        parentDossierId,
      });

      const curator = curators.find((c) => c.id === curatorId);
      if (!curator) {
        await route.fulfill({ status: 404, json: { error: 'Curador não encontrado.' } });
        return;
      }

      const catalogTmdbIds = new Set(
        movies.map((m) => m.tmdbId).filter((id): id is number => id !== null),
      );
      const dismissedTmdbIds = new Set(dismissals.map((d) => d.tmdbId));
      const existingList = dossiersByCurator.get(curatorId) ?? [];
      const previouslySuggestedIds = new Set(
        existingList.flatMap((d) => d.items.map((item) => item.tmdbId)),
      );

      // First try films not in catalog, not dismissed, and not yet shown for this curator
      let candidates = filmPool.filter(
        (film) =>
          !catalogTmdbIds.has(film.tmdbId) &&
          !dismissedTmdbIds.has(film.tmdbId) &&
          !previouslySuggestedIds.has(film.tmdbId),
      );

      if (candidates.length < 4) {
        const secondary = filmPool.filter(
          (film) =>
            !catalogTmdbIds.has(film.tmdbId) &&
            !dismissedTmdbIds.has(film.tmdbId) &&
            !candidates.some((c) => c.tmdbId === film.tmdbId),
        );
        candidates = [...candidates, ...secondary];
      }

      const selected = candidates.slice(0, 4);
      const now = new Date().toISOString();
      const dossierId = makeUuid('30000000', nextDossierSeq++);
      const batchNumber = existingList.length + 1;

      const items: DossierItemDTO[] = selected.map((film, idx) => ({
        id: makeUuid('40000000', nextItemSeq++),
        dossierId,
        position: idx + 1,
        tmdbId: film.tmdbId,
        title: film.title,
        originalTitle: film.originalTitle,
        director: film.director,
        releaseYear: film.releaseYear,
        overview: film.overview,
        posterUrl: film.posterUrl,
        originalLanguage: film.originalLanguage,
        rationale: film.rationale,
        affinityNote: film.affinityNote,
        intensityWarning: film.intensityWarning,
        actionStatus: 'pending',
        addedMovieId: null,
        createdAt: now,
      }));

      const editorialIntro = moodNote
        ? `Leva ${batchNumber} de ${curator.name} sintonizada em "${moodNote}": quatro sessões verificadas que tensionam forma, ritmo e risco autoral.`
        : `Leva ${batchNumber} de ${curator.name}: quatro descobertas calibradas para dialogar com as zonas vivas do seu acervo.`;

      const dossier: DossierDTO = {
        id: dossierId,
        curatorId,
        moodNote,
        parentDossierId,
        editorialIntro,
        modelUsed: 'google/gemini-2.5-flash',
        createdAt: now,
        items,
      };

      dossiersByCurator.set(curatorId, [dossier, ...existingList]);
      await route.fulfill({ status: 201, json: { dossier } });
      return;
    }

    await route.fulfill({ status: 405, json: { error: 'Method not allowed' } });
  });

  // POST /api/dossiers/items/[itemId]/add
  await page.route(/\/api\/dossiers\/items\/[^/?]+\/add(\?.*)?$/, async (route: Route) => {
    if (route.request().method() !== 'POST') {
      await route.fulfill({ status: 405, json: { error: 'Method not allowed' } });
      return;
    }
    const parts = new URL(route.request().url()).pathname.split('/');
    const itemId = parts[parts.length - 2] ?? '';
    lastRequests.addItemIds.push(itemId);

    const ctx = findItemContext(itemId);
    if (!ctx) {
      await route.fulfill({ status: 404, json: { error: 'Item do dossiê não encontrado.' } });
      return;
    }

    const { curator, item } = ctx;
    const existingMovie = movies.find((m) => m.tmdbId === item.tmdbId);
    if (existingMovie) {
      item.actionStatus = 'added';
      item.addedMovieId = existingMovie.id;
      await route.fulfill({
        status: 200,
        json: { item, movie: existingMovie, alreadyInCatalog: true },
      });
      return;
    }

    const now = new Date().toISOString();
    const movieTags: TagDTO[] = curator.affinityTags.map((name) => ({
      id: `tag-${slugify(name)}`,
      name,
      slug: slugify(name),
    }));

    const createdMovie: MovieDTO = {
      id: makeUuid('50000000', nextMovieSeq++),
      tmdbId: item.tmdbId,
      source: 'tmdb',
      title: item.title,
      originalTitle: item.originalTitle,
      director: item.director,
      releaseYear: item.releaseYear,
      overview: item.overview,
      posterUrl: item.posterUrl,
      originalLanguage: item.originalLanguage,
      status: 'want_to_watch',
      rating: null,
      tags: movieTags,
      watchedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    movies = [createdMovie, ...movies];
    item.actionStatus = 'added';
    item.addedMovieId = createdMovie.id;

    await route.fulfill({
      status: 200,
      json: { item, movie: createdMovie, alreadyInCatalog: false },
    });
  });

  // POST /api/dossiers/items/[itemId]/dismiss
  await page.route(/\/api\/dossiers\/items\/[^/?]+\/dismiss(\?.*)?$/, async (route: Route) => {
    if (route.request().method() !== 'POST') {
      await route.fulfill({ status: 405, json: { error: 'Method not allowed' } });
      return;
    }
    const parts = new URL(route.request().url()).pathname.split('/');
    const itemId = parts[parts.length - 2] ?? '';
    lastRequests.dismissItemIds.push(itemId);

    const ctx = findItemContext(itemId);
    if (!ctx) {
      await route.fulfill({ status: 404, json: { error: 'Item do dossiê não encontrado.' } });
      return;
    }

    const { dossier, item } = ctx;
    if (!dismissals.some((d) => d.tmdbId === item.tmdbId)) {
      dismissals.push({
        tmdbId: item.tmdbId,
        title: item.title,
        curatorId: dossier.curatorId,
      });
    }
    item.actionStatus = 'dismissed';

    await route.fulfill({ status: 200, json: { item } });
  });

  // Shared /api/movies (used by Acervo page and synced with dossier /add)
  await page.route(/\/api\/movies(\?.*)?$/, async (route: Route) => {
    const req = route.request();
    if (req.method() === 'GET') {
      const url = new URL(req.url());
      const status = url.searchParams.get('status');
      const tag = url.searchParams.get('tag');
      const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();

      const filtered = movies.filter((m) => {
        if (status && status !== 'all' && m.status !== status) return false;
        if (tag && !m.tags.some((t) => t.slug === tag)) return false;
        if (q) {
          const hay = `${m.title} ${m.originalTitle ?? ''} ${m.director ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      await route.fulfill({
        status: 200,
        json: { movies: filtered, tags: buildTagCounts(movies) },
      });
      return;
    }

    if (req.method() === 'POST') {
      const body = req.postDataJSON() as Record<string, unknown>;
      const now = new Date().toISOString();
      const rawTags = Array.isArray(body.tags) ? (body.tags as string[]) : [];
      const tags = rawTags.map((name) => ({
        id: `tag-${slugify(name)}`,
        name: name.trim(),
        slug: slugify(name),
      }));
      const status = (body.status as MovieStatus | undefined) ?? 'want_to_watch';
      const rating = status === 'watched' ? ((body.rating as MovieRating | null) ?? null) : null;

      const created: MovieDTO = {
        id: makeUuid('50000000', nextMovieSeq++),
        tmdbId: typeof body.tmdbId === 'number' ? body.tmdbId : null,
        source: body.mode === 'tmdb' ? 'tmdb' : 'manual',
        title: String(body.title ?? 'Sem título'),
        originalTitle: null,
        director: (body.director as string | null) ?? null,
        releaseYear: (body.releaseYear as number | null) ?? null,
        overview: (body.overview as string | null) ?? null,
        posterUrl: (body.posterUrl as string | null) ?? null,
        originalLanguage: null,
        status,
        rating,
        tags,
        watchedAt: status === 'watched' ? now : null,
        createdAt: now,
        updatedAt: now,
      };
      movies = [created, ...movies];
      await route.fulfill({ status: 201, json: { movie: created } });
      return;
    }

    await route.fulfill({ status: 405, json: { error: 'Method not allowed' } });
  });

  await page.route(/\/api\/movies\/[^/?]+(\?.*)?$/, async (route: Route) => {
    const req = route.request();
    const id = new URL(req.url()).pathname.split('/').pop() ?? '';
    const idx = movies.findIndex((m) => m.id === id);

    if (idx === -1) {
      await route.fulfill({ status: 404, json: { error: 'Filme não encontrado.' } });
      return;
    }

    if (req.method() === 'GET') {
      await route.fulfill({ status: 200, json: { movie: movies[idx] } });
      return;
    }

    if (req.method() === 'DELETE') {
      movies = movies.filter((m) => m.id !== id);
      await route.fulfill({ status: 200, json: { ok: true } });
      return;
    }

    if (req.method() === 'PATCH') {
      const current = movies[idx]!;
      const body = req.postDataJSON() as Record<string, unknown>;
      const updated: MovieDTO = {
        ...current,
        title: typeof body.title === 'string' ? body.title : current.title,
        status: (body.status as MovieStatus | undefined) ?? current.status,
        updatedAt: new Date().toISOString(),
      };
      movies = movies.map((m) => (m.id === id ? updated : m));
      await route.fulfill({ status: 200, json: { movie: updated } });
      return;
    }

    await route.fulfill({ status: 405, json: { error: 'Method not allowed' } });
  });

  // Defensive /api/tags & /api/profiles & /api/lists mocks
  await page.route(/\/api\/profiles(\?.*)?$/, async (route: Route) => {
    await route.fulfill({
      status: 200,
      json: {
        profiles: [
          {
            id: '10000000-0000-4000-8000-000000000001',
            name: 'Principal',
            slug: 'principal',
            monogram: 'PR',
            isDefault: true,
            createdAt: '2026-11-28T00:00:00.000Z',
            updatedAt: '2026-11-28T00:00:00.000Z',
          },
        ],
        activeProfileId: '10000000-0000-4000-8000-000000000001',
      },
    });
  });

  await page.route(/\/api\/lists(\?.*)?$/, async (route: Route) => {
    await route.fulfill({ status: 200, json: { lists: [] } });
  });

  await page.route(/\/api\/tags(\?.*)?$/, async (route: Route) => {
    if (route.request().method() !== 'GET') {
      await route.fulfill({ status: 405, json: { error: 'Method not allowed' } });
      return;
    }
    await route.fulfill({ status: 200, json: { tags: buildTagCounts(movies) } });
  });

  return {
    getCurators: () => curators,
    getMovies: () => movies,
    getDismissals: () => dismissals,
    getDossiers: (curatorId: string) => dossiersByCurator.get(curatorId) ?? [],
    failNextDossierWith: (status, error) => {
      pendingDossierFault = {
        status,
        error:
          error ??
          (status === 429
            ? 'Muitas requisições em sequência. Aguarde alguns instantes.'
            : status === 401
              ? 'Não autenticado.'
              : 'Serviço de curadoria indisponível no momento.'),
      };
    },
    failNextDraftWith: (status, error) => {
      pendingDraftFault = {
        status,
        error:
          error ??
          (status === 429
            ? 'Muitas requisições em sequência. Aguarde alguns instantes.'
            : status === 401
              ? 'Não autenticado.'
              : 'Serviço de rascunho indisponível no momento.'),
      };
    },
    failNextDossierReadWith: (status) => {
      pendingDossierReadFault = {
        status,
        error: 'Não autenticado.',
      };
    },
    clearDossiersForCurator: (curatorId: string) => {
      dossiersByCurator.set(curatorId, []);
    },
    lastRequests,
  };
}

function attachErrorMonitors(page: Page): {
  consoleErrors: string[];
  pageErrors: string[];
} {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  return { consoleErrors, pageErrors };
}

async function loginWithPin(page: Page, pin: string = TEST_PIN): Promise<void> {
  await page.goto('/pin');
  await expect(page).toHaveURL(/\/pin$/);
  await page.getByLabel('PIN de acesso').fill(pin);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

async function goToCuradoriaViaNav(page: Page): Promise<void> {
  const curadoriaLink = page.getByRole('link', { name: /^Curadoria$/i }).first();
  await expect(curadoriaLink).toBeVisible();
  await curadoriaLink.click();
  await expect(page).toHaveURL(/\/curadoria$/);
}

async function goToAcervoViaNav(page: Page): Promise<void> {
  const acervoLink = page.getByRole('link', { name: /^Acervo$/i }).first();
  await expect(acervoLink).toBeVisible();
  await acervoLink.click();
  await expect(page).toHaveURL(/\/$/);
}

async function waitForCuradoriaLoaded(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: /Gerar dossiê/i })).toBeVisible();
}

async function selectCurator(page: Page, curatorName: string): Promise<void> {
  const namePattern = new RegExp(escapeRegex(curatorName), 'i');

  // 1. Mobile/responsive <select> containing an option with curatorName
  const matchingSelect = page
    .locator('select')
    .filter({ has: page.locator('option', { hasText: curatorName }) })
    .first();

  if ((await matchingSelect.count()) > 0 && (await matchingSelect.isVisible())) {
    const optionValue = await matchingSelect
      .locator('option', { hasText: curatorName })
      .first()
      .getAttribute('value');
    if (optionValue) {
      await matchingSelect.selectOption(optionValue);
      return;
    }
  }

  // 2. Visible sidebar/list button or tab outside dialogs
  const mainArea = page.locator('body');
  const candidateButton = mainArea
    .getByRole('button', { name: namePattern })
    .or(mainArea.getByRole('tab', { name: namePattern }));

  const count = await candidateButton.count();
  for (let i = 0; i < count; i += 1) {
    const btn = candidateButton.nth(i);
    if (await btn.isVisible()) {
      await btn.click();
      return;
    }
  }

  // 3. Mobile listbox/combobox trigger ([aria-haspopup]) if present
  const popupTrigger = page.locator('[aria-haspopup]').first();
  if ((await popupTrigger.count()) > 0 && (await popupTrigger.isVisible())) {
    await popupTrigger.click();
    const option = page
      .getByRole('option', { name: namePattern })
      .or(page.getByRole('button', { name: namePattern }))
      .first();
    await expect(option).toBeVisible();
    await option.click();
    return;
  }

  throw new Error(`Não foi possível selecionar o curador "${curatorName}" no viewport atual.`);
}

async function findMoodNoteInput(page: Page): Promise<Locator> {
  const candidates = page
    .locator('main, form, section')
    .getByLabel(/humor|nota|pedido|clima|contexto|ajuste/i)
    .or(
      page
        .locator('main, form, section')
        .getByPlaceholder(/humor|nota|pedido|clima|contexto|noite|ajuste/i),
    );

  const count = await candidates.count();
  for (let i = 0; i < count; i += 1) {
    const loc = candidates.nth(i);
    if (await loc.isVisible()) {
      const inDialog = await loc.evaluate((el) => Boolean(el.closest('[role="dialog"]')));
      if (!inDialog) {
        return loc;
      }
    }
  }

  return page.locator('main textarea, main input[type="text"]').first();
}

function isExactApiPath(
  res: { url: () => string; request: () => { method: () => string } },
  pathname: string,
  method: string,
): boolean {
  try {
    return new URL(res.url()).pathname === pathname && res.request().method() === method;
  } catch {
    return false;
  }
}

function getDossierCard(page: Page, title: string): Locator {
  const posterLocator = page.locator('img[alt^="Pôster de "], span:text-is("Acervo")');
  return page
    .locator('article, li, section, div')
    .filter({ hasText: title })
    .filter({ has: posterLocator })
    .filter({ hasText: /Dispensar|Quero ver|Adicionado|No acervo|Dispensado/i })
    .filter({
      hasNot: page.getByRole('button', {
        name: /Gerar dossiê|Pedir outra leva com ajuste/i,
      }),
    })
    .last();
}

async function requestAdjustedBatch(page: Page, adjustmentNote: string): Promise<void> {
  const adjustButton = page.getByRole('button', { name: /Pedir outra leva com ajuste/i }).first();
  await expect(adjustButton).toBeVisible();

  // Pre-fill main mood note in case clicking "Pedir outra leva com ajuste" submits immediately
  const moodInput = await findMoodNoteInput(page);
  if ((await moodInput.count()) > 0 && (await moodInput.isVisible())) {
    await moodInput.fill(adjustmentNote);
  }

  const postState: { status: number | null } = { status: null };
  const dossierPostPromise = page
    .waitForResponse((res) => isExactApiPath(res, '/api/dossiers', 'POST'), {
      timeout: 3000,
    })
    .then((res) => {
      postState.status = res.status();
    })
    .catch(() => undefined);

  await adjustButton.click();

  const dialog = page.getByRole('dialog');
  const inlineConfirm = page
    .getByRole('button', { name: /Gerar nova leva|Confirmar ajuste|Enviar ajuste/i })
    .first();

  await Promise.race([
    dossierPostPromise,
    dialog.waitFor({ state: 'visible', timeout: 800 }).catch(() => undefined),
    page.waitForTimeout(350),
  ]);

  if (postState.status !== null) {
    expect(postState.status).toBe(201);
    return;
  }

  if (await dialog.isVisible()) {
    const dialogInput = dialog.locator('textarea, input[type="text"]').first();
    await expect(dialogInput).toBeVisible();
    await dialogInput.fill(adjustmentNote);
    const submitBtn = dialog
      .getByRole('button', { name: /Gerar|Pedir|Enviar|Confirmar/i })
      .first();
    const waitPost = page.waitForResponse((res) => isExactApiPath(res, '/api/dossiers', 'POST'));
    await submitBtn.click();
    expect((await waitPost).status()).toBe(201);
    return;
  }

  // Inline adjustment reveal case
  const inlineInput = page
    .getByLabel(/ajuste/i)
    .or(page.getByPlaceholder(/ajuste/i))
    .first();
  if ((await inlineInput.count()) > 0 && (await inlineInput.isVisible())) {
    await inlineInput.fill(adjustmentNote);
  }
  if (await inlineConfirm.isVisible()) {
    const waitPost = page.waitForResponse((res) => isExactApiPath(res, '/api/dossiers', 'POST'));
    await inlineConfirm.click();
    expect((await waitPost).status()).toBe(201);
    return;
  }

  await dossierPostPromise;
  expect(postState.status).toBe(201);
}

async function selectDossierFromHistory(page: Page, matcher: string | RegExp): Promise<void> {
  const pattern = typeof matcher === 'string' ? new RegExp(escapeRegex(matcher), 'i') : matcher;

  // 1. Check for a history <select> (distinct from curator selector)
  const selects = page.locator('select');
  const selectCount = await selects.count();
  for (let i = 0; i < selectCount; i += 1) {
    const sel = selects.nth(i);
    if (!(await sel.isVisible())) continue;
    const options = sel.locator('option');
    const optCount = await options.count();
    for (let j = 0; j < optCount; j += 1) {
      const opt = options.nth(j);
      const text = (await opt.textContent()) ?? '';
      if (pattern.test(text)) {
        const val = await opt.getAttribute('value');
        if (val !== null) {
          await sel.selectOption(val);
          return;
        }
      }
    }
  }

  // 2. Check for history buttons/tabs
  const historyBtn = page
    .getByRole('button', { name: pattern })
    .or(page.getByRole('tab', { name: pattern }))
    .first();
  await expect(historyBtn).toBeVisible();
  await historyBtn.click();
}

async function openCreateCuratorModal(page: Page): Promise<Locator> {
  const trigger = page
    .getByRole('button', { name: /Novo curador|Criar curador|Adicionar curador/i })
    .first();
  await expect(trigger).toBeVisible();
  await trigger.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

async function openEditCuratorModal(page: Page): Promise<Locator> {
  const trigger = page
    .getByRole('button', { name: /Editar curador|Editar perfil|Configurar curador|Editar/i })
    .first();
  await expect(trigger).toBeVisible();
  await trigger.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

async function fillObscurityLevel(dialog: Locator, level: ObscurityLevel): Promise<void> {
  const select = dialog.getByLabel(/obscuridade/i).first();
  if ((await select.count()) > 0 && (await select.isVisible())) {
    const tagName = await select.evaluate((el) => el.tagName.toLowerCase());
    if (tagName === 'select') {
      await select.selectOption(level);
      return;
    }
  }

  const labelMap: Record<ObscurityLevel, RegExp> = {
    balanced: /Equilibrado|Balanced/i,
    cult: /Cult/i,
    underground: /Underground/i,
  };
  await dialog.getByRole('button', { name: labelMap[level] }).or(dialog.getByRole('radio', { name: labelMap[level] })).first().click();
}

async function fillCuratorForm(dialog: Locator, input: CuratorInput): Promise<void> {
  await dialog.getByLabel(/^Nome/i).first().fill(input.name);
  await dialog.getByLabel(/Subtítulo|Subtitulo/i).first().fill(input.subtitle);
  await dialog.getByLabel(/Manifesto/i).first().fill(input.manifesto);

  if (input.referenceWorks !== undefined) {
    const refInput = dialog.getByLabel(/farol|referência|referencias|diretores/i).first();
    await refInput.fill(input.referenceWorks);
  }

  if (input.avoidNotes !== undefined) {
    const avoidInput = dialog.getByLabel(/evitar/i).first();
    await avoidInput.fill(input.avoidNotes);
  }

  await fillObscurityLevel(dialog, input.obscurityLevel);

  if (input.affinityTags && input.affinityTags.length > 0) {
    const tagInput = dialog.getByLabel(/tags/i).first();
    for (const tag of input.affinityTags) {
      await tagInput.fill(tag);
      await tagInput.press('Enter');
    }
  }
}

async function assertEditorialVisualRubric(page: Page): Promise<void> {
  const audit = await page.evaluate(() => {
    const docEl = document.documentElement;
    const bodyStyle = getComputedStyle(document.body);
    const h1 = document.querySelector('h1');
    const h1Style = h1 ? getComputedStyle(h1) : null;

    const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    const hasEmoji = emojiRegex.test(document.body.innerText);

    const violations: string[] = [];

    if (docEl.scrollWidth > window.innerWidth) {
      violations.push(
        `Horizontal overflow: scrollWidth=${docEl.scrollWidth} > innerWidth=${window.innerWidth}`,
      );
    }

    if (bodyStyle.backgroundColor === 'rgb(0, 0, 0)') {
      violations.push('Body background is pure #000000 rgb(0, 0, 0)');
    }

    const elements = Array.from(document.querySelectorAll<HTMLElement>('body, body *'));
    for (const el of elements) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;

      if (style.backdropFilter && style.backdropFilter !== 'none') {
        violations.push(`Forbidden backdrop-filter (${style.backdropFilter}) on <${el.tagName}>`);
      }

      if (
        style.backgroundImage &&
        style.backgroundImage !== 'none' &&
        /(linear|radial|conic)-gradient/i.test(style.backgroundImage)
      ) {
        violations.push(`Forbidden gradient backgroundImage on <${el.tagName}>`);
      }

      const rect = el.getBoundingClientRect();
      if (rect.width >= 100 && rect.height >= 100) {
        if (style.backgroundColor === 'rgb(0, 0, 0)') {
          violations.push(`Large surface uses pure #000000 on <${el.tagName}>`);
        }
        const radius = parseFloat(style.borderTopLeftRadius || '0');
        if (radius >= 12) {
          violations.push(`Overly rounded large surface (${radius}px) on <${el.tagName}>`);
        }
      }

      if (
        style.position === 'fixed' &&
        !(rect.width >= window.innerWidth * 0.9 && rect.height >= window.innerHeight * 0.9)
      ) {
        violations.push(`Forbidden floating fixed element on <${el.tagName}>`);
      }
    }

    return {
      bodyBg: bodyStyle.backgroundColor,
      bodyColor: bodyStyle.color,
      bodyFont: bodyStyle.fontFamily,
      h1Font: h1Style?.fontFamily ?? null,
      hasEmoji,
      violations,
    };
  });

  expect(audit.violations).toEqual([]);
  expect(audit.hasEmoji).toBe(false);
  expect(audit.bodyBg).toBe('rgb(20, 20, 22)');
  expect(audit.bodyColor).toBe('rgb(242, 237, 228)');
  expect(audit.h1Font).toBeTruthy();
  expect(audit.h1Font).not.toBe(audit.bodyFont);
}

test.describe('Curadoria Especializada — Tiers 1–4 E2E Suite', () => {
  test.use({ serviceWorkers: 'block' });

  // ---------------------------------------------------------------------------
  // TIER 1: Core Functional & Happy-Path Coverage (T1.1 – T1.9)
  // ---------------------------------------------------------------------------

  test('T1.1: enforces auth boundary on /curadoria, logs in via PIN cookie, and navigates cleanly between Acervo and Curadoria', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorMonitors(page);
    await setupCuradoriaMocks(page);

    // Unauthenticated /curadoria redirects to /pin
    await page.goto('/curadoria');
    await expect(page).toHaveURL(/\/pin$/);
    await expect(page.getByRole('heading', { name: 'Cinemateca Pessoal' })).toBeVisible();

    // Real PIN auth lands on /
    await page.getByLabel('PIN de acesso').fill(TEST_PIN);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { name: 'Parasita' })).toBeVisible();

    // Verify EditorialNav renders both links
    await expect(page.getByRole('link', { name: /^Acervo$/i }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: /^Curadoria$/i }).first()).toBeVisible();

    // Navigate to /curadoria
    const curatorsGet = page.waitForResponse((res) => isExactApiPath(res, '/api/curators', 'GET'));
    await goToCuradoriaViaNav(page);
    expect((await curatorsGet).status()).toBe(200);
    await waitForCuradoriaLoaded(page);

    // Verify cookie is httpOnly and localStorage is untouched
    const storageCheck = await page.evaluate(() => ({
      documentCookie: document.cookie,
      localStorageLength: window.localStorage.length,
    }));
    expect(storageCheck.documentCookie).not.toContain('cinemateca_session');
    expect(storageCheck.localStorageLength).toBe(0);

    // Navigate back to Acervo (/)
    await goToAcervoViaNav(page);
    await expect(page.getByRole('heading', { name: 'Parasita' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Drive My Car' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Aftersun' })).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('T1.2: lists all 4 canonical preset curators and switches active curator header and dossier query', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorMonitors(page);
    await setupCuradoriaMocks(page);
    await loginWithPin(page);
    await goToCuradoriaViaNav(page);
    await waitForCuradoriaLoaded(page);

    // Select non-default presets first so each switch reliably issues GET /api/dossiers
    for (const presetName of ['Terror Niilista & Post-Horror', 'Acervo em Diálogo']) {
      const dossiersGet = page.waitForResponse((res) => isExactApiPath(res, '/api/dossiers', 'GET'));
      await selectCurator(page, presetName);
      const res = await dossiersGet;
      expect(res.status()).toBe(200);
    }

    // Revisiting the already-loaded initial curator may serve from client cache or re-fetch
    await selectCurator(page, 'Novo Extremismo Europeu');
    await expect(page.getByText(/New French Extremity e fronteiras radicais/i)).toBeVisible();

    const sensoryDossiersGet = page.waitForResponse((res) =>
      isExactApiPath(res, '/api/dossiers', 'GET'),
    );
    await selectCurator(page, 'Cinema Sensorial & Hipnótico');
    expect((await sensoryDossiersGet).status()).toBe(200);

    // Active header reflects Cinema Sensorial & Hipnótico
    await expect(page.getByText(/Cinema tátil, alucinógeno e atmosférico/i)).toBeVisible();
    await expect(page.getByText(/Privilegia ritmo hipnótico/i)).toBeVisible();
    await expect(page.getByText('Sensorial').first()).toBeVisible();
    await expect(page.getByText('Hipnótico').first()).toBeVisible();
    await expect(page.getByText('Alucinógeno').first()).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('T1.3: generates a dossier without moodNote and renders editorial intro + 4 verified PosterArtwork cards', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorMonitors(page);
    const mocks = await setupCuradoriaMocks(page);
    await loginWithPin(page);
    await goToCuradoriaViaNav(page);
    await waitForCuradoriaLoaded(page);

    await selectCurator(page, 'Novo Extremismo Europeu');

    const postDossier = page.waitForResponse((res) => isExactApiPath(res, '/api/dossiers', 'POST'));
    await page.getByRole('button', { name: /Gerar dossiê/i }).click();
    const res = await postDossier;
    expect(res.status()).toBe(201);

    const lastPayload = mocks.lastRequests.createDossierPayloads.at(-1);
    expect(lastPayload?.curatorId).toBe(PRESET_IDS.newEuropeanExtremism);
    expect(lastPayload?.moodNote ?? null).toBeNull();

    const generatedDossier = mocks.getDossiers(PRESET_IDS.newEuropeanExtremism)[0]!;
    expect(generatedDossier.items).toHaveLength(4);
    await expect(page.getByText(generatedDossier.editorialIntro)).toBeVisible();

    for (const item of generatedDossier.items) {
      const card = getDossierCard(page, item.title);
      await expect(card).toBeVisible();
      await expect(card.getByText(item.director!)).toBeVisible();
      await expect(card.getByText(String(item.releaseYear))).toBeVisible();
      await expect(card.getByText(item.rationale)).toBeVisible();
      await expect(card.getByText(item.affinityNote)).toBeVisible();
      await expect(card.getByText(item.intensityWarning)).toBeVisible();

      const posterImg = card.getByRole('img', { name: `Pôster de ${item.title}` });
      await expect(posterImg).toBeVisible();
      const naturalWidth = await posterImg.evaluate((el) => (el as HTMLImageElement).naturalWidth);
      expect(naturalWidth).toBeGreaterThan(0);
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('T1.4: generates a dossier with custom moodNote and surfaces mood context + 4 distinct films', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorMonitors(page);
    const mocks = await setupCuradoriaMocks(page);
    await loginWithPin(page);
    await goToCuradoriaViaNav(page);
    await waitForCuradoriaLoaded(page);

    await selectCurator(page, 'Cinema Sensorial & Hipnótico');

    const mood = 'Algo noturno, hipnótico e sem diálogos excessivos';
    const moodInput = await findMoodNoteInput(page);
    await moodInput.fill(mood);

    const postDossier = page.waitForResponse((res) => isExactApiPath(res, '/api/dossiers', 'POST'));
    await page.getByRole('button', { name: /Gerar dossiê/i }).click();
    const res = await postDossier;
    expect(res.status()).toBe(201);

    const payload = mocks.lastRequests.createDossierPayloads.at(-1);
    expect(payload?.moodNote).toBe(mood);

    const dossier = mocks.getDossiers(PRESET_IDS.sensoryHypnotic)[0]!;
    await expect(page.getByText(mood).first()).toBeVisible();
    await expect(page.getByText(dossier.editorialIntro)).toBeVisible();

    const titles = new Set(dossier.items.map((item) => item.title));
    expect(titles.size).toBe(4);
    for (const item of dossier.items) {
      await expect(getDossierCard(page, item.title)).toBeVisible();
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('T1.5: handles + Quero ver and Dispensar card actions and persists states across reload', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorMonitors(page);
    const mocks = await setupCuradoriaMocks(page);
    await loginWithPin(page);
    await goToCuradoriaViaNav(page);
    await waitForCuradoriaLoaded(page);

    await selectCurator(page, 'Novo Extremismo Europeu');
    const postDossier = page.waitForResponse((res) => isExactApiPath(res, '/api/dossiers', 'POST'));
    await page.getByRole('button', { name: /Gerar dossiê/i }).click();
    expect((await postDossier).status()).toBe(201);

    const dossier = mocks.getDossiers(PRESET_IDS.newEuropeanExtremism)[0]!;
    const itemToAdd = dossier.items[0]!;
    const itemToDismiss = dossier.items[1]!;
    const pendingItem = dossier.items[2]!;

    await expect(getDossierCard(page, itemToAdd.title)).toBeVisible();

    // + Quero ver on item 1
    const addWait = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/dossiers/items/${itemToAdd.id}/add`) &&
        res.request().method() === 'POST',
    );
    await getDossierCard(page, itemToAdd.title)
      .getByRole('button', { name: /\+?\s*Quero ver/i })
      .click();
    const addRes = await addWait;
    expect(addRes.status()).toBe(200);
    expect(itemToAdd.actionStatus).toBe('added');

    // Dispensar on item 2
    const dismissWait = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/dossiers/items/${itemToDismiss.id}/dismiss`) &&
        res.request().method() === 'POST',
    );
    await getDossierCard(page, itemToDismiss.title)
      .getByRole('button', { name: /Dispensar/i })
      .click();
    const dismissRes = await dismissWait;
    expect(dismissRes.status()).toBe(200);
    expect(itemToDismiss.actionStatus).toBe('dismissed');

    // Reload page and confirm persisted states from GET /api/dossiers
    await page.reload();
    await waitForCuradoriaLoaded(page);
    await selectCurator(page, 'Novo Extremismo Europeu');

    const addedCard = getDossierCard(page, itemToAdd.title);
    await expect(addedCard).toBeVisible();
    await expect(
      addedCard
        .getByText(/Adicionado|No acervo/i)
        .or(addedCard.getByRole('button', { name: /\+?\s*Quero ver/i }))
        .first(),
    ).toBeVisible();

    const addBtnOnAdded = addedCard.getByRole('button', { name: /\+?\s*Quero ver|Adicionado|No acervo/i }).first();
    if (await addBtnOnAdded.count()) {
      await expect(addBtnOnAdded).toBeDisabled();
    }

    const dismissedCard = getDossierCard(page, itemToDismiss.title);
    await expect(dismissedCard).toBeVisible();
    const dismissBtnOnDismissed = dismissedCard
      .getByRole('button', { name: /Dispensar|Dispensado/i })
      .first();
    if (await dismissBtnOnDismissed.count()) {
      await expect(dismissBtnOnDismissed).toBeDisabled();
    }

    const stillPendingCard = getDossierCard(page, pendingItem.title);
    await expect(stillPendingCard.getByRole('button', { name: /\+?\s*Quero ver/i })).toBeEnabled();
    await expect(stillPendingCard.getByRole('button', { name: /Dispensar/i })).toBeEnabled();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('T1.6: requests adjusted follow-up batch with parentDossierId and switches history cleanly without re-generating', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorMonitors(page);
    const mocks = await setupCuradoriaMocks(page);
    await loginWithPin(page);
    await goToCuradoriaViaNav(page);
    await waitForCuradoriaLoaded(page);

    await selectCurator(page, 'Terror Niilista & Post-Horror');
    await (await findMoodNoteInput(page)).fill('Leva inicial sombria');

    const firstPost = page.waitForResponse((res) => isExactApiPath(res, '/api/dossiers', 'POST'));
    await page.getByRole('button', { name: /Gerar dossiê/i }).click();
    expect((await firstPost).status()).toBe(201);

    const dossier1 = mocks.getDossiers(PRESET_IDS.nihilistPostHorror)[0]!;
    await expect(page.getByText(dossier1.editorialIntro)).toBeVisible();

    const adjustment = 'Menos violência explícita, mais atmosfera psicológica';
    await requestAdjustedBatch(page, adjustment);

    const dossiersAfter = mocks.getDossiers(PRESET_IDS.nihilistPostHorror);
    expect(dossiersAfter).toHaveLength(2);
    const dossier2 = dossiersAfter[0]!;
    const lastPayload = mocks.lastRequests.createDossierPayloads.at(-1);
    expect(lastPayload?.parentDossierId).toBe(dossier1.id);
    expect(lastPayload?.moodNote).toBe(adjustment);

    // Dossier 2 is active with fresh items
    await expect(page.getByText(dossier2.editorialIntro)).toBeVisible();
    await expect(getDossierCard(page, dossier2.items[0]!.title)).toBeVisible();

    // Switch back to dossier 1 via discrete history switcher (must NOT trigger POST /api/dossiers)
    const postCountBeforeSwitch = mocks.lastRequests.createDossierPayloads.length;
    await selectDossierFromHistory(page, 'Leva inicial sombria');
    await expect(page.getByText(dossier1.editorialIntro)).toBeVisible();
    await expect(getDossierCard(page, dossier1.items[0]!.title)).toBeVisible();

    // Switch forward to dossier 2
    await selectDossierFromHistory(page, adjustment);
    await expect(page.getByText(dossier2.editorialIntro)).toBeVisible();
    expect(mocks.lastRequests.createDossierPayloads.length).toBe(postCountBeforeSwitch);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('T1.7: creates a custom curator via CuratorEditorModal and selects it', async ({ page }) => {
    const { consoleErrors, pageErrors } = attachErrorMonitors(page);
    const mocks = await setupCuradoriaMocks(page);
    await loginWithPin(page);
    await goToCuradoriaViaNav(page);
    await waitForCuradoriaLoaded(page);

    const dialog = await openCreateCuratorModal(page);
    await fillCuratorForm(dialog, {
      name: 'Gótico Slow Cinema',
      subtitle: 'Catedrais vazias e névoa perpétua',
      manifesto: 'Obras de ritmo glacial centradas em arquitetura decadente e silêncio.',
      referenceWorks: 'Béla Tarr, Carl Theodor Dreyer, Lav Diaz',
      avoidNotes: 'Cortes rápidos e trilha pop.',
      obscurityLevel: 'cult',
      affinityTags: ['Gótico', 'Slow Cinema'],
    });

    const createWait = page.waitForResponse((res) => isExactApiPath(res, '/api/curators', 'POST'));
    await dialog.getByRole('button', { name: /Salvar|Criar curador/i }).first().click();
    const res = await createWait;
    expect(res.status()).toBe(201);

    await expect(dialog).toBeHidden();
    expect(mocks.getCurators().some((c) => c.name === 'Gótico Slow Cinema')).toBe(true);

    await selectCurator(page, 'Gótico Slow Cinema');
    await expect(page.getByText('Catedrais vazias e névoa perpétua')).toBeVisible();
    await expect(page.getByText('Slow Cinema').first()).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('T1.8: drafts curator profile with AI (Rascunhar perfil com IA) and allows editing before saving', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorMonitors(page);
    const mocks = await setupCuradoriaMocks(page);
    await loginWithPin(page);
    await goToCuradoriaViaNav(page);
    await waitForCuradoriaLoaded(page);

    const dialog = await openCreateCuratorModal(page);
    const promptInput = dialog
      .getByLabel(/rascunh|descreva|ideia|frase|prompt/i)
      .or(dialog.getByPlaceholder(/rascunh|descreva|ideia|frase|cinema/i))
      .first();
    await expect(promptInput).toBeVisible();
    const promptText = 'Cinema japonês urbano solitário dos anos 90';
    await promptInput.fill(promptText);

    const draftWait = page.waitForResponse((res) =>
      isExactApiPath(res, '/api/curators/draft', 'POST'),
    );
    await dialog.getByRole('button', { name: /Rascunhar perfil com IA/i }).click();
    const draftRes = await draftWait;
    expect(draftRes.status()).toBe(200);
    expect(mocks.lastRequests.draftPayloads.at(-1)?.prompt).toBe(promptText);

    // Fields auto-populate with AI draft
    await expect(dialog.getByLabel(/^Nome/i).first()).toHaveValue('Solidão Urbana Japonesa 90s');
    await expect(dialog.getByLabel(/Subtítulo|Subtitulo/i).first()).toHaveValue(
      'Asfalto chuvoso, neon frio e derive noturna',
    );
    await expect(dialog.getByLabel(/Manifesto/i).first()).toHaveValue(/isolamento urbano/i);
    await expect(dialog.getByText('Urbano').first()).toBeVisible();

    // User can edit drafted fields before saving
    await dialog.getByLabel(/^Nome/i).first().fill('Tóquio 90s Noturno');
    const saveWait = page.waitForResponse((res) => isExactApiPath(res, '/api/curators', 'POST'));
    await dialog.getByRole('button', { name: /Salvar|Criar curador/i }).first().click();
    expect((await saveWait).status()).toBe(201);

    await expect(dialog).toBeHidden();
    expect(mocks.getCurators().some((c) => c.name === 'Tóquio 90s Noturno')).toBe(true);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('T1.9: edits preset, restores canonical preset via Restaurar padrão, duplicates preset, and deletes custom copy', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorMonitors(page);
    const mocks = await setupCuradoriaMocks(page);
    await loginWithPin(page);
    await goToCuradoriaViaNav(page);
    await waitForCuradoriaLoaded(page);

    await selectCurator(page, 'Terror Niilista & Post-Horror');

    // 1. Edit preset
    let dialog = await openEditCuratorModal(page);
    await dialog.getByLabel(/Subtítulo|Subtitulo/i).first().fill('Subtítulo editado temporariamente');
    const patchWait = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/curators/${PRESET_IDS.nihilistPostHorror}`) &&
        res.request().method() === 'PATCH',
    );
    await dialog.getByRole('button', { name: /Salvar/i }).first().click();
    expect((await patchWait).status()).toBe(200);
    await expect(dialog).toBeHidden();
    await expect(page.getByText('Subtítulo editado temporariamente')).toBeVisible();

    // 2. Restore canonical preset
    dialog = await openEditCuratorModal(page);
    const resetWait = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/curators/${PRESET_IDS.nihilistPostHorror}/reset`) &&
        res.request().method() === 'POST',
    );
    await dialog.getByRole('button', { name: /Restaurar padrão/i }).click();
    expect((await resetWait).status()).toBe(200);
    if (await dialog.isVisible()) {
      await dialog.getByRole('button', { name: /Fechar|Cancelar/i }).first().click();
    }
    await expect(page.getByText('Terror elevado, desolação e horror psicológico')).toBeVisible();

    // 3. Duplicate preset into custom curator
    dialog = await openEditCuratorModal(page);
    const dupWait = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/curators/${PRESET_IDS.nihilistPostHorror}/duplicate`) &&
        res.request().method() === 'POST',
    );
    await dialog.getByRole('button', { name: /Duplicar/i }).click();
    expect((await dupWait).status()).toBe(201);
    if (await dialog.isVisible()) {
      await dialog.getByRole('button', { name: /Fechar|Cancelar/i }).first().click();
    }

    const copyName = 'Terror Niilista & Post-Horror (Cópia)';
    expect(mocks.getCurators().some((c) => c.name === copyName && !c.isPreset)).toBe(true);

    // 4. Select custom copy and delete it
    await selectCurator(page, copyName);
    dialog = await openEditCuratorModal(page);
    const deleteWait = page.waitForResponse(
      (res) =>
        /^\/api\/curators\/[^/]+$/.test(new URL(res.url()).pathname) &&
        res.request().method() === 'DELETE',
    );
    await dialog
      .getByRole('button', {
        name: /Excluir(?:\s+(?:curador|perfil))?|Remover\s+(?:curador|perfil)/i,
      })
      .first()
      .click();
    // Handle optional two-step confirmation button if shown
    const confirmDelete = dialog
      .getByRole('button', { name: /Confirmar exclusão|Confirmar/i })
      .first();
    const hasConfirmStep = await confirmDelete
      .waitFor({ state: 'visible', timeout: 500 })
      .then(() => true)
      .catch(() => false);
    if (hasConfirmStep) {
      await confirmDelete.click();
    }
    expect((await deleteWait).status()).toBe(200);
    await expect(dialog).toBeHidden();
    expect(mocks.getCurators().some((c) => c.name === copyName)).toBe(false);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  // ---------------------------------------------------------------------------
  // TIER 2: Boundary, Negative & Error Cases (T2.1 – T2.8)
  // ---------------------------------------------------------------------------

  test('T2.1: rejects empty/whitespace curator form submission cleanly without closing modal', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorMonitors(page);
    const mocks = await setupCuradoriaMocks(page);
    await loginWithPin(page);
    await goToCuradoriaViaNav(page);
    await waitForCuradoriaLoaded(page);

    const initialCount = mocks.getCurators().length;
    const dialog = await openCreateCuratorModal(page);
    await dialog.getByLabel(/^Nome/i).first().fill('   ');
    await dialog.getByLabel(/Subtítulo|Subtitulo/i).first().fill('   ');
    await dialog.getByLabel(/Manifesto/i).first().fill('   ');
    await dialog.getByRole('button', { name: /Salvar|Criar curador/i }).first().click();

    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('alert')).toBeVisible();
    expect(mocks.getCurators().length).toBe(initialCount);

    // Clear expected 400 console error if server-side validation was hit
    consoleErrors.length = 0;
    expect(pageErrors).toEqual([]);
  });

  test('T2.2: rejects empty AI draft prompt without wiping existing form values', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorMonitors(page);
    const mocks = await setupCuradoriaMocks(page);
    await loginWithPin(page);
    await goToCuradoriaViaNav(page);
    await waitForCuradoriaLoaded(page);

    const dialog = await openCreateCuratorModal(page);
    await dialog.getByLabel(/^Nome/i).first().fill('Rascunho Preservado');

    const promptInput = dialog
      .getByLabel(/rascunh|descreva|ideia|frase|prompt/i)
      .or(dialog.getByPlaceholder(/rascunh|descreva|ideia|frase|cinema/i))
      .first();
    await promptInput.fill('   ');
    await dialog.getByRole('button', { name: /Rascunhar perfil com IA/i }).click();

    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('alert')).toBeVisible();
    await expect(dialog.getByLabel(/^Nome/i).first()).toHaveValue('Rascunho Preservado');
    expect(mocks.lastRequests.draftPayloads.every((p) => p.prompt.length === 0)).toBe(true);

    consoleErrors.length = 0;
    expect(pageErrors).toEqual([]);
  });

  test('T2.3: protects preset curators from deletion in both UI and API (403)', async ({ page }) => {
    const { consoleErrors, pageErrors } = attachErrorMonitors(page);
    const mocks = await setupCuradoriaMocks(page);
    await loginWithPin(page);
    await goToCuradoriaViaNav(page);
    await waitForCuradoriaLoaded(page);

    await selectCurator(page, 'Acervo em Diálogo');
    const dialog = await openEditCuratorModal(page);

    await expect(dialog.getByRole('button', { name: /Restaurar padrão/i })).toBeVisible();
    await expect(dialog.getByRole('button', { name: /Duplicar/i })).toBeVisible();
    await expect(dialog.getByRole('button', { name: /Excluir curador|Excluir perfil/i })).toHaveCount(
      0,
    );
    await dialog.getByRole('button', { name: /Fechar|Cancelar/i }).first().click();

    // Direct API contract verification for preset delete guard
    const deleteStatus = await page.evaluate(async (presetId) => {
      const res = await fetch(`/api/curators/${presetId}`, { method: 'DELETE' });
      return res.status;
    }, PRESET_IDS.catalogDialogue);
    expect([400, 403]).toContain(deleteStatus);
    expect(mocks.getCurators().some((c) => c.id === PRESET_IDS.catalogDialogue)).toBe(true);

    // Clear intentional 403 console error
    consoleErrors.length = 0;
    expect(pageErrors).toEqual([]);
  });

  test('T2.4: handles 429 rate-limit responses cleanly on dossier generation and AI draft and recovers on retry', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorMonitors(page);
    const mocks = await setupCuradoriaMocks(page);
    await loginWithPin(page);
    await goToCuradoriaViaNav(page);
    await waitForCuradoriaLoaded(page);

    await selectCurator(page, 'Novo Extremismo Europeu');
    const moodText = 'Preservar este humor após 429';
    const moodInput = await findMoodNoteInput(page);
    await moodInput.fill(moodText);

    // 429 on POST /api/dossiers
    mocks.failNextDossierWith(429, 'Muitas requisições em sequência. Aguarde alguns instantes.');
    const rateLimitWait = page.waitForResponse((res) => isExactApiPath(res, '/api/dossiers', 'POST'));
    await page.getByRole('button', { name: /Gerar dossiê/i }).click();
    expect((await rateLimitWait).status()).toBe(429);
    await expect(page.getByRole('alert').filter({ hasText: /Muitas requisições/i })).toBeVisible();
    await expect(moodInput).toHaveValue(moodText);
    consoleErrors.length = 0;

    // Retry succeeds cleanly
    const retryWait = page.waitForResponse((res) => isExactApiPath(res, '/api/dossiers', 'POST'));
    await page.getByRole('button', { name: /Gerar dossiê/i }).click();
    expect((await retryWait).status()).toBe(201);
    await expect(getDossierCard(page, mocks.getDossiers(PRESET_IDS.newEuropeanExtremism)[0]!.items[0]!.title)).toBeVisible();

    // 429 on POST /api/curators/draft
    const dialog = await openCreateCuratorModal(page);
    const promptInput = dialog
      .getByLabel(/rascunh|descreva|ideia|frase|prompt/i)
      .or(dialog.getByPlaceholder(/rascunh|descreva|ideia|frase|cinema/i))
      .first();
    await promptInput.fill('Noir minimalista francês');
    mocks.failNextDraftWith(429, 'Limite de rascunhos atingido. Aguarde.');
    const draftRateLimitWait = page.waitForResponse((res) =>
      isExactApiPath(res, '/api/curators/draft', 'POST'),
    );
    await dialog.getByRole('button', { name: /Rascunhar perfil com IA/i }).click();
    expect((await draftRateLimitWait).status()).toBe(429);
    await expect(dialog.getByRole('alert').filter({ hasText: /Limite de rascunhos/i })).toBeVisible();
    consoleErrors.length = 0;

    // Retry draft succeeds cleanly
    const draftRetry = page.waitForResponse((res) =>
      isExactApiPath(res, '/api/curators/draft', 'POST'),
    );
    await dialog.getByRole('button', { name: /Rascunhar perfil com IA/i }).click();
    expect((await draftRetry).status()).toBe(200);
    await expect(dialog.getByLabel(/^Nome/i).first()).toHaveValue('Solidão Urbana Japonesa 90s');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('T2.5: surfaces 502 upstream failure in alert without losing curator context and recovers on retry', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorMonitors(page);
    const mocks = await setupCuradoriaMocks(page);
    await loginWithPin(page);
    await goToCuradoriaViaNav(page);
    await waitForCuradoriaLoaded(page);

    await selectCurator(page, 'Cinema Sensorial & Hipnótico');
    mocks.failNextDossierWith(502, 'Serviço de curadoria indisponível no momento.');
    const badGatewayWait = page.waitForResponse((res) =>
      isExactApiPath(res, '/api/dossiers', 'POST'),
    );
    await page.getByRole('button', { name: /Gerar dossiê/i }).click();
    expect((await badGatewayWait).status()).toBe(502);

    await expect(
      page.getByRole('alert').filter({ hasText: /indisponível/i }),
    ).toBeVisible();
    await expect(page.getByText(/Cinema tátil, alucinógeno e atmosférico/i)).toBeVisible();
    consoleErrors.length = 0;

    const retryWait = page.waitForResponse((res) => isExactApiPath(res, '/api/dossiers', 'POST'));
    await page.getByRole('button', { name: /Gerar dossiê/i }).click();
    expect((await retryWait).status()).toBe(201);
    await expect(
      getDossierCard(page, mocks.getDossiers(PRESET_IDS.sensoryHypnotic)[0]!.items[0]!.title),
    ).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('T2.6: renders clear editorial empty state when curator has zero dossiers', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorMonitors(page);
    await setupCuradoriaMocks(page);
    await loginWithPin(page);
    await goToCuradoriaViaNav(page);
    await waitForCuradoriaLoaded(page);

    await selectCurator(page, 'Acervo em Diálogo');
    await expect(page.getByRole('button', { name: /Gerar dossiê/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Pedir outra leva com ajuste/i })).toHaveCount(0);
    await expect(page.getByText(/nenhum dossiê|primeiro dossiê|gere um dossiê|sem dossiês/i).first()).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('T2.7: redirects cleanly to /pin when API returns 401 mid-session', async ({ page }) => {
    const { consoleErrors, pageErrors } = attachErrorMonitors(page);
    const mocks = await setupCuradoriaMocks(page);
    await loginWithPin(page);
    await goToCuradoriaViaNav(page);
    await waitForCuradoriaLoaded(page);

    mocks.failNextDossierWith(401, 'Não autenticado.');
    // Clear browser session cookie so src/proxy.ts does not bounce /pin back to /
    await page.context().clearCookies();
    const unauthWait = page.waitForResponse((res) => isExactApiPath(res, '/api/dossiers', 'POST'));
    await page.getByRole('button', { name: /Gerar dossiê/i }).click();
    expect((await unauthWait).status()).toBe(401);
    await expect(page).toHaveURL(/\/pin$/);
    await expect(page.getByRole('heading', { name: 'Cinemateca Pessoal' })).toBeVisible();

    // Clear expected 401 console error from intentional session expiry
    consoleErrors.length = 0;
    expect(pageErrors).toEqual([]);
  });

  test('T2.8: handles posterUrl=null fallback, long metadata without horizontal overflow, and alreadyInCatalog=true gracefully', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorMonitors(page);
    const longTitle =
      'Crônicas Intermináveis da Melancolia Subterrânea na Fronteira Pós-Industrial Contemporânea';
    const longDirector = 'Direção Coletiva Experimental do Centro de Pesquisa Cinematográfica';
    const seededDossierId = '30000000-0000-4000-8000-000000000208';
    const seededCreatedAt = '2026-11-26T14:00:00.000Z';
    const seededDossier: DossierDTO = {
      id: seededDossierId,
      curatorId: PRESET_IDS.newEuropeanExtremism,
      moodNote: null,
      parentDossierId: null,
      editorialIntro:
        'Leva verificada de casos de borda: pôster ausente, metadados extensos e título já catalogado.',
      modelUsed: 'google/gemini-2.5-flash',
      createdAt: seededCreatedAt,
      items: [
        {
          id: '40000000-0000-4000-8000-000000000201',
          dossierId: seededDossierId,
          position: 1,
          tmdbId: 496243, // Already in initial catalog (Parasita) -> triggers alreadyInCatalog: true
          title: 'Parasita',
          originalTitle: '기생충',
          director: 'Bong Joon-ho',
          releaseYear: 2019,
          overview: 'Toda a família de Ki-taek está desempregada.',
          posterUrl: 'https://image.tmdb.org/t/p/w500/parasite.jpg',
          originalLanguage: 'ko',
          rationale: 'Releitura de tensão de classe e arquitetura doméstica.',
          affinityNote: 'Já presente no acervo para testar idempotência.',
          intensityWarning: 'Violência súbita e tensão social crescente.',
          actionStatus: 'pending',
          addedMovieId: null,
          createdAt: seededCreatedAt,
        },
        {
          id: '40000000-0000-4000-8000-000000000202',
          dossierId: seededDossierId,
          position: 2,
          tmdbId: 999001,
          title: longTitle,
          originalTitle: 'Long Experimental Title',
          director: longDirector,
          releaseYear: 1994,
          overview: 'Estudo radical de som ambiente e textura analógica em 16mm.',
          posterUrl: null,
          originalLanguage: 'fr',
          rationale:
            'Ensaio extensivo sobre duração, silêncio e ruído mecânico em espaços industriais abandonados sem cortes convencionais.',
          affinityNote:
            'Conecta-se com obras de tempo dilatado, observação rigorosa e fotografia monocromática de alto contraste.',
          intensityWarning:
            'Estímulo sonoro grave contínuo e ausência de estrutura narrativa tradicional.',
          actionStatus: 'pending',
          addedMovieId: null,
          createdAt: seededCreatedAt,
        },
        {
          id: '40000000-0000-4000-8000-000000000203',
          dossierId: seededDossierId,
          position: 3,
          tmdbId: 999002,
          title: 'O Espelho Noturno',
          originalTitle: 'Zerkalo',
          director: 'Andrei Tarkovsky',
          releaseYear: 1975,
          overview: 'Memórias poéticas de infância e guerra.',
          posterUrl: 'https://image.tmdb.org/t/p/w500/mirror.jpg',
          originalLanguage: 'ru',
          rationale: 'Fluxo de consciência em planos aquáticos e fogo.',
          affinityNote: 'Referência basilar para cinema poético.',
          intensityWarning: 'Intensidade emocional e imagens oníricas.',
          actionStatus: 'pending',
          addedMovieId: null,
          createdAt: seededCreatedAt,
        },
        {
          id: '40000000-0000-4000-8000-000000000204',
          dossierId: seededDossierId,
          position: 4,
          tmdbId: 999003,
          title: 'Vagabundo',
          originalTitle: 'Sans toit ni loi',
          director: 'Agnès Varda',
          releaseYear: 1985,
          overview: 'Retrato invernal de uma andarilha no sul da França.',
          posterUrl: 'https://image.tmdb.org/t/p/w500/vagabond.jpg',
          originalLanguage: 'fr',
          rationale: 'Travellings frios que recusam romantização da errância.',
          affinityNote: 'Rigor documental com sensibilidade autoral.',
          intensityWarning: 'Desolação invernal e desfecho trágico.',
          actionStatus: 'pending',
          addedMovieId: null,
          createdAt: seededCreatedAt,
        },
      ],
    };

    const mocks = await setupCuradoriaMocks(page, {
      initialDossiersByCuratorId: {
        [PRESET_IDS.newEuropeanExtremism]: [seededDossier],
      },
    });
    await loginWithPin(page);
    await goToCuradoriaViaNav(page);
    await waitForCuradoriaLoaded(page);
    await selectCurator(page, 'Novo Extremismo Europeu');

    // Typographic PosterArtwork fallback for posterUrl: null
    const longCard = getDossierCard(page, longTitle);
    await expect(longCard).toBeVisible();
    await expect(longCard.getByText('Acervo', { exact: true })).toBeVisible();
    await expect(longCard.getByRole('img', { name: `Pôster de ${longTitle}` })).toHaveCount(0);

    // Zero horizontal overflow (especially critical on 390x844)
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);

    // + Quero ver on film already in catalog returns alreadyInCatalog: true without duplicating
    const initialMoviesCount = mocks.getMovies().length;
    const addExistingWait = page.waitForResponse(
      (res) =>
        isExactApiPath(res, '/api/dossiers/items/40000000-0000-4000-8000-000000000201/add', 'POST'),
    );
    const parasiteCard = getDossierCard(page, 'Parasita');
    await expect(parasiteCard).toBeVisible();
    await parasiteCard.getByRole('button', { name: /\+?\s*Quero ver/i }).click();
    const addExistingRes = await addExistingWait;
    expect(addExistingRes.status()).toBe(200);
    const addExistingJson = (await addExistingRes.json()) as {
      alreadyInCatalog?: boolean;
    };
    expect(addExistingJson.alreadyInCatalog).toBe(true);
    expect(mocks.getMovies().length).toBe(initialMoviesCount);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  // ---------------------------------------------------------------------------
  // TIER 3: Cross-Feature & Persistence Integration (T3.1 – T3.3)
  // ---------------------------------------------------------------------------

  test('T3.1: syncs + Quero ver from Curadoria into Acervo catalog and tag filters', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorMonitors(page);
    await setupCuradoriaMocks(page);
    await loginWithPin(page);
    await goToCuradoriaViaNav(page);
    await waitForCuradoriaLoaded(page);

    await selectCurator(page, 'Cinema Sensorial & Hipnótico');
    const postDossier = page.waitForResponse((res) => isExactApiPath(res, '/api/dossiers', 'POST'));
    await page.getByRole('button', { name: /Gerar dossiê/i }).click();
    expect((await postDossier).status()).toBe(201);

    const enterTheVoidCard = getDossierCard(page, 'Enter the Void');
    await expect(enterTheVoidCard).toBeVisible();

    const addWait = page.waitForResponse(
      (res) => res.url().includes('/add') && res.request().method() === 'POST',
    );
    await enterTheVoidCard.getByRole('button', { name: /\+?\s*Quero ver/i }).click();
    expect((await addWait).status()).toBe(200);

    // Navigate back to Acervo (/) and verify real-time catalog & tag sync
    await goToAcervoViaNav(page);
    await page.getByRole('tab', { name: 'Quero ver' }).click();
    await expect(page.getByRole('heading', { name: 'Enter the Void' })).toBeVisible();
    await expect(page.getByText(/4 filmes? · 3 quero ver/i)).toBeVisible();

    // Filter by curator affinity tag 'Hipnótico'
    await page
      .getByLabel('Filtro rápido por tags de clima')
      .getByRole('button', { name: /Hipnótico/i })
      .click();
    await expect(page.getByRole('heading', { name: 'Enter the Void' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Drive My Car' })).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('T3.2: dismiss + add loop excludes both dismissed and cataloged films from follow-up batches', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorMonitors(page);
    const mocks = await setupCuradoriaMocks(page);
    await loginWithPin(page);
    await goToCuradoriaViaNav(page);
    await waitForCuradoriaLoaded(page);

    await selectCurator(page, 'Novo Extremismo Europeu');
    const postDossier1 = page.waitForResponse((res) => isExactApiPath(res, '/api/dossiers', 'POST'));
    await page.getByRole('button', { name: /Gerar dossiê/i }).click();
    expect((await postDossier1).status()).toBe(201);

    const dossier1 = mocks.getDossiers(PRESET_IDS.newEuropeanExtremism)[0]!;
    const dismissedItem = dossier1.items[0]!;
    const addedItem = dossier1.items[1]!;

    const dismissWait = page.waitForResponse((res) =>
      isExactApiPath(res, `/api/dossiers/items/${dismissedItem.id}/dismiss`, 'POST'),
    );
    await getDossierCard(page, dismissedItem.title)
      .getByRole('button', { name: /Dispensar/i })
      .click();
    expect((await dismissWait).status()).toBe(200);

    const addWait = page.waitForResponse((res) =>
      isExactApiPath(res, `/api/dossiers/items/${addedItem.id}/add`, 'POST'),
    );
    await getDossierCard(page, addedItem.title)
      .getByRole('button', { name: /\+?\s*Quero ver/i })
      .click();
    expect((await addWait).status()).toBe(200);

    await requestAdjustedBatch(page, 'Mais rigor formal europeu');

    const dossier2 = mocks.getDossiers(PRESET_IDS.newEuropeanExtremism)[0]!;
    const dossier2TmdbIds = dossier2.items.map((i) => i.tmdbId);
    expect(dossier2TmdbIds).not.toContain(dismissedItem.tmdbId);
    expect(dossier2TmdbIds).not.toContain(addedItem.tmdbId);
    await expect(getDossierCard(page, dismissedItem.title)).toHaveCount(0);
    await expect(getDossierCard(page, addedItem.title)).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('T3.3: persists AI-drafted, manually refined custom curator and generated dossier across page reload', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorMonitors(page);
    const mocks = await setupCuradoriaMocks(page);
    await loginWithPin(page);
    await goToCuradoriaViaNav(page);
    await waitForCuradoriaLoaded(page);

    const dialog = await openCreateCuratorModal(page);
    const promptInput = dialog
      .getByLabel(/rascunh|descreva|ideia|frase|prompt/i)
      .or(dialog.getByPlaceholder(/rascunh|descreva|ideia|frase|cinema/i))
      .first();
    await promptInput.fill('Deriva urbana noturna asiática');
    const draftWait = page.waitForResponse((res) =>
      isExactApiPath(res, '/api/curators/draft', 'POST'),
    );
    await dialog.getByRole('button', { name: /Rascunhar perfil com IA/i }).click();
    expect((await draftWait).status()).toBe(200);
    await expect(dialog.getByLabel(/^Nome/i).first()).toHaveValue('Solidão Urbana Japonesa 90s');

    const refinedName = 'Deriva Noturna Curada';
    await dialog.getByLabel(/^Nome/i).first().fill(refinedName);
    await dialog.getByLabel(/tags/i).first().fill('Chuva');
    await dialog.getByLabel(/tags/i).first().press('Enter');

    const saveWait = page.waitForResponse((res) => isExactApiPath(res, '/api/curators', 'POST'));
    await dialog.getByRole('button', { name: /Salvar|Criar curador/i }).first().click();
    expect((await saveWait).status()).toBe(201);
    await expect(dialog).toBeHidden();

    await selectCurator(page, refinedName);
    await (await findMoodNoteInput(page)).fill('Sessão de madrugada');
    const postDossier = page.waitForResponse((res) => isExactApiPath(res, '/api/dossiers', 'POST'));
    await page.getByRole('button', { name: /Gerar dossiê/i }).click();
    expect((await postDossier).status()).toBe(201);

    const customCurator = mocks.getCurators().find((c) => c.name === refinedName)!;
    const generatedDossier = mocks.getDossiers(customCurator.id)[0]!;
    await expect(page.getByText(generatedDossier.editorialIntro)).toBeVisible();

    // Full browser reload preserves custom curator and its generated dossier
    await page.reload();
    await waitForCuradoriaLoaded(page);
    await selectCurator(page, refinedName);
    await expect(page.getByText(generatedDossier.editorialIntro)).toBeVisible();
    await expect(getDossierCard(page, generatedDossier.items[0]!.title)).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  // ---------------------------------------------------------------------------
  // TIER 4: Real-World Workflows & Editorial Visual Rubric (T4.1 – T4.4)
  // ---------------------------------------------------------------------------

  test('T4.1: passes strict Editorial Visual Rubric on /curadoria idle, active dossier, and card actions', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorMonitors(page);
    const mocks = await setupCuradoriaMocks(page);
    await loginWithPin(page);
    await goToCuradoriaViaNav(page);
    await waitForCuradoriaLoaded(page);

    await assertEditorialVisualRubric(page);

    const postDossier = page.waitForResponse((res) => isExactApiPath(res, '/api/dossiers', 'POST'));
    await page.getByRole('button', { name: /Gerar dossiê/i }).click();
    expect((await postDossier).status()).toBe(201);
    const dossier = mocks.getDossiers(mocks.getCurators()[0]!.id)[0]!;
    await expect(getDossierCard(page, dossier.items[0]!.title)).toBeVisible();
    await assertEditorialVisualRubric(page);

    const addWait = page.waitForResponse((res) =>
      isExactApiPath(res, `/api/dossiers/items/${dossier.items[0]!.id}/add`, 'POST'),
    );
    await getDossierCard(page, dossier.items[0]!.title)
      .getByRole('button', { name: /\+?\s*Quero ver/i })
      .click();
    expect((await addWait).status()).toBe(200);

    const dismissWait = page.waitForResponse((res) =>
      isExactApiPath(res, `/api/dossiers/items/${dossier.items[1]!.id}/dismiss`, 'POST'),
    );
    await getDossierCard(page, dossier.items[1]!.title)
      .getByRole('button', { name: /Dispensar/i })
      .click();
    expect((await dismissWait).status()).toBe(200);
    await assertEditorialVisualRubric(page);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('T4.2: passes strict Editorial Visual Rubric while CuratorEditorModal and AI draft preview are open', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorMonitors(page);
    await setupCuradoriaMocks(page);
    await loginWithPin(page);
    await goToCuradoriaViaNav(page);
    await waitForCuradoriaLoaded(page);

    const dialog = await openCreateCuratorModal(page);
    await assertEditorialVisualRubric(page);

    const promptInput = dialog
      .getByLabel(/rascunh|descreva|ideia|frase|prompt/i)
      .or(dialog.getByPlaceholder(/rascunh|descreva|ideia|frase|cinema/i))
      .first();
    await promptInput.fill('Arquitetura brutalista e horror cósmico');
    const draftWait = page.waitForResponse((res) =>
      isExactApiPath(res, '/api/curators/draft', 'POST'),
    );
    await dialog.getByRole('button', { name: /Rascunhar perfil com IA/i }).click();
    expect((await draftWait).status()).toBe(200);
    await expect(dialog.getByLabel(/^Nome/i).first()).toHaveValue('Solidão Urbana Japonesa 90s');
    await assertEditorialVisualRubric(page);

    await dialog.getByRole('button', { name: /Fechar|Cancelar/i }).first().click();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('T4.3: completes full end-to-end curator lifecycle journey across Curadoria and Acervo', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorMonitors(page);
    const mocks = await setupCuradoriaMocks(page);
    await loginWithPin(page);
    await goToCuradoriaViaNav(page);
    await waitForCuradoriaLoaded(page);

    // 1. Duplicate preset
    await selectCurator(page, 'Cinema Sensorial & Hipnótico');
    let dialog = await openEditCuratorModal(page);
    const dupWait = page.waitForResponse(
      (res) =>
        isExactApiPath(res, `/api/curators/${PRESET_IDS.sensoryHypnotic}/duplicate`, 'POST'),
    );
    await dialog.getByRole('button', { name: /Duplicar/i }).click();
    expect((await dupWait).status()).toBe(201);
    if (await dialog.isVisible()) {
      await dialog.getByRole('button', { name: /Fechar|Cancelar/i }).first().click();
    }

    const copyName = 'Cinema Sensorial & Hipnótico (Cópia)';
    const copyCurator = mocks.getCurators().find((c) => c.name === copyName)!;
    await selectCurator(page, copyName);

    // 2. Customize duplicated curator
    dialog = await openEditCuratorModal(page);
    const customName = 'Laboratório Sensorial Pessoal';
    await dialog.getByLabel(/^Nome/i).first().fill(customName);
    const patchWait = page.waitForResponse((res) =>
      isExactApiPath(res, `/api/curators/${copyCurator.id}`, 'PATCH'),
    );
    await dialog.getByRole('button', { name: /Salvar/i }).first().click();
    expect((await patchWait).status()).toBe(200);
    await expect(dialog).toBeHidden();
    await selectCurator(page, customName);

    // 3. Generate dossier #1, add 1 film, dismiss 1 film
    await (await findMoodNoteInput(page)).fill('Primeira incursão');
    const postDossier1 = page.waitForResponse((res) => isExactApiPath(res, '/api/dossiers', 'POST'));
    await page.getByRole('button', { name: /Gerar dossiê/i }).click();
    expect((await postDossier1).status()).toBe(201);
    const customCurator = mocks.getCurators().find((c) => c.name === customName)!;
    const dossier1 = mocks.getDossiers(customCurator.id)[0]!;
    const addedItem = dossier1.items[0]!;
    const dismissedItem = dossier1.items[1]!;
    const addedTitle = addedItem.title;
    const dismissedTitle = dismissedItem.title;

    const addWait = page.waitForResponse((res) =>
      isExactApiPath(res, `/api/dossiers/items/${addedItem.id}/add`, 'POST'),
    );
    await getDossierCard(page, addedTitle).getByRole('button', { name: /\+?\s*Quero ver/i }).click();
    expect((await addWait).status()).toBe(200);

    const dismissWait = page.waitForResponse((res) =>
      isExactApiPath(res, `/api/dossiers/items/${dismissedItem.id}/dismiss`, 'POST'),
    );
    await getDossierCard(page, dismissedTitle).getByRole('button', { name: /Dispensar/i }).click();
    expect((await dismissWait).status()).toBe(200);

    // 4. Request adjusted batch #2, then inspect #1 via history
    await requestAdjustedBatch(page, 'Segunda incursão mais abstrata');
    const dossier2 = mocks.getDossiers(customCurator.id)[0]!;
    await expect(page.getByText(dossier2.editorialIntro)).toBeVisible();
    await selectDossierFromHistory(page, 'Primeira incursão');
    await expect(page.getByText(dossier1.editorialIntro)).toBeVisible();

    // 5. Delete custom curator
    dialog = await openEditCuratorModal(page);
    const deleteWait = page.waitForResponse((res) =>
      isExactApiPath(res, `/api/curators/${customCurator.id}`, 'DELETE'),
    );
    await dialog
      .getByRole('button', {
        name: /Excluir(?:\s+(?:curador|perfil))?|Remover\s+(?:curador|perfil)/i,
      })
      .first()
      .click();
    const confirmDelete = dialog
      .getByRole('button', { name: /Confirmar exclusão|Confirmar/i })
      .first();
    const hasConfirmStep = await confirmDelete
      .waitFor({ state: 'visible', timeout: 500 })
      .then(() => true)
      .catch(() => false);
    if (hasConfirmStep) {
      await confirmDelete.click();
    }
    expect((await deleteWait).status()).toBe(200);
    await expect(dialog).toBeHidden();

    // 6. Navigate back to Acervo and confirm added film is in Quero ver
    await goToAcervoViaNav(page);
    await page.getByRole('tab', { name: 'Quero ver' }).click();
    await expect(page.getByRole('heading', { name: addedTitle })).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('T4.4: modifies preset curator, generates dossier, and restores full canonical preset while keeping dossier history intact', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorMonitors(page);
    const mocks = await setupCuradoriaMocks(page);
    await loginWithPin(page);
    await goToCuradoriaViaNav(page);
    await waitForCuradoriaLoaded(page);

    await selectCurator(page, 'Novo Extremismo Europeu');

    // Edit manifesto & add custom tag
    let dialog = await openEditCuratorModal(page);
    await dialog
      .getByLabel(/Manifesto/i)
      .first()
      .fill('Manifesto customizado antes da restauração.');
    await dialog.getByLabel(/tags/i).first().fill('Experimental');
    await dialog.getByLabel(/tags/i).first().press('Enter');
    const patchWait = page.waitForResponse((res) =>
      isExactApiPath(res, `/api/curators/${PRESET_IDS.newEuropeanExtremism}`, 'PATCH'),
    );
    await dialog.getByRole('button', { name: /Salvar/i }).first().click();
    expect((await patchWait).status()).toBe(200);
    await expect(dialog).toBeHidden();
    await expect(page.getByText('Manifesto customizado antes da restauração.')).toBeVisible();

    // Generate a dossier before restoring
    const postDossier = page.waitForResponse((res) => isExactApiPath(res, '/api/dossiers', 'POST'));
    await page.getByRole('button', { name: /Gerar dossiê/i }).click();
    expect((await postDossier).status()).toBe(201);
    const dossiersBeforeReset = mocks.getDossiers(PRESET_IDS.newEuropeanExtremism);
    expect(dossiersBeforeReset).toHaveLength(1);
    const dossierIntro = dossiersBeforeReset[0]!.editorialIntro;
    await expect(page.getByText(dossierIntro)).toBeVisible();

    // Restore canonical preset
    dialog = await openEditCuratorModal(page);
    const resetWait = page.waitForResponse((res) =>
      isExactApiPath(res, `/api/curators/${PRESET_IDS.newEuropeanExtremism}/reset`, 'POST'),
    );
    await dialog.getByRole('button', { name: /Restaurar padrão/i }).click();
    expect((await resetWait).status()).toBe(200);
    if (await dialog.isVisible()) {
      await dialog.getByRole('button', { name: /Fechar|Cancelar/i }).first().click();
    }

    // Canonical fields restored while generated dossier remains visible
    await expect(
      page.getByText(
        'Investiga obras europeias que confrontam corpo, desejo, alienação e violência moral sem concessões conciliatórias.',
      ),
    ).toBeVisible();
    await expect(page.getByText('New French Extremity e fronteiras radicais')).toBeVisible();
    await expect(page.getByText(dossierIntro)).toBeVisible();

    const restoredCurator = mocks
      .getCurators()
      .find((c) => c.id === PRESET_IDS.newEuropeanExtremism)!;
    expect(restoredCurator.affinityTags).toEqual(['Extremo', 'Transgressor', 'Europeu']);
    expect(restoredCurator.obscurityLevel).toBe('cult');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
