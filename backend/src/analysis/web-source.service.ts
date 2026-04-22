import { Injectable, Logger } from '@nestjs/common';
import axios from 'axios';
import { cleanText } from './text.utils';

export type ExternalSourceDocument = {
  id: number;
  title: string;
  content: string;
  sourceType: 'web';
  url?: string;
  provider:
    | 'wikipedia'
    | 'openalex'
    | 'serpapi'
    | 'semantic_scholar'
    | 'serpapi_google_scholar';
};

type SearchProvider = {
  name: ExternalSourceDocument['provider'];
  search(query: string, limit: number): Promise<ExternalSourceDocument[]>;
};

@Injectable()
export class WebSourceService {
  private readonly logger = new Logger(WebSourceService.name);
  private providers: SearchProvider[];

  constructor() {
    this.providers = [
      this.createWikipediaProvider(),
      this.createOpenAlexProvider(),
      this.createSemanticScholarProvider(),
      this.createSerpApiGoogleScholarProvider(),
      this.createSerpApiProvider(),
    ];
  }

  async searchRelevantSources(
    targetText: string,
  ): Promise<ExternalSourceDocument[]> {
    const query = this.extractSearchQuery(targetText);
    if (!query) return [];

    this.logger.log(`Buscando fuentes web con query: "${query}"`);
    let results = await this.runSearch(query);

    if (results.length === 0) {
      const fallbackQuery = query.split(' ').slice(0, 3).join(' ');
      this.logger.warn(
        `0 resultados, reintentando con query simplificada: "${fallbackQuery}"`,
      );
      results = await this.runSearch(fallbackQuery);
    }

    const deduplicated = this.deduplicateByUrlOrContent(results).slice(0, 20);
    this.logger.log(
      `Total fuentes web después de deduplicar: ${deduplicated.length}`,
    );
    return deduplicated;
  }

  private async runSearch(query: string): Promise<ExternalSourceDocument[]> {
    const results = await Promise.allSettled(
      this.providers.map((provider) => provider.search(query, 5)),
    );

    const merged: ExternalSourceDocument[] = [];
    for (let i = 0; i < results.length; i++) {
      const result = results[i];
      const providerName = this.providers[i].name;
      if (result.status === 'fulfilled') {
        this.logger.log(`${providerName}: ${result.value.length} resultado(s)`);
        merged.push(...result.value);
      } else {
        this.logger.warn(`${providerName}: falló — ${result.reason}`);
      }
    }
    return merged;
  }

  private createWikipediaProvider(): SearchProvider {
    return {
      name: 'wikipedia',
      search: async (
        query: string,
        limit: number,
      ): Promise<ExternalSourceDocument[]> => {
        const headers = {
          'User-Agent': `PrototipoTesis/1.0 (mailto:${process.env.CONTACT_EMAIL || 'prototipo-tesis@localhost'})`,
          Accept: 'application/json',
        };

        const url = `https://es.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&srlimit=${limit}`;
        const searchResponse = await axios.get(url, { timeout: 8000, headers });
        const payload = searchResponse.data as {
          query?: { search?: Array<{ pageid: number; title: string }> };
        };
        const results = payload.query?.search || [];
        if (!results.length) return [];

        const docs: ExternalSourceDocument[] = [];
        for (const item of results) {
          const extractUrl = `https://es.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&pageids=${item.pageid}&format=json&exsectionformat=plain&exsentences=15`;
          try {
            const extractResponse = await axios.get(extractUrl, {
              timeout: 8000,
              headers,
            });
            const extractPayload = extractResponse.data as {
              query?: {
                pages?: Record<string, { extract?: string; title?: string }>;
              };
            };
            const page = extractPayload.query?.pages?.[String(item.pageid)];
            const text = page?.extract?.trim() || '';
            if (!text || text.length < 100) continue;

            docs.push({
              id: -(item.pageid || docs.length + 1),
              title: page?.title || item.title,
              content: text,
              sourceType: 'web',
              url: `https://es.wikipedia.org/?curid=${item.pageid}`,
              provider: 'wikipedia',
            });
          } catch {
            // ignorar errores individuales
          }
        }
        return docs;
      },
    };
  }

  private createOpenAlexProvider(): SearchProvider {
    return {
      name: 'openalex',
      search: async (
        query: string,
        limit: number,
      ): Promise<ExternalSourceDocument[]> => {
        const url = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=${limit}&select=id,display_name,abstract_inverted_index,primary_location`;
        const response = await axios.get(url, { timeout: 8000 });
        const payload = response.data as {
          results?: Array<{
            id?: string;
            display_name?: string;
            abstract_inverted_index?: Record<string, number[]>;
            primary_location?: { landing_page_url?: string };
          }>;
        };
        const works = payload.results || [];
        const docs: ExternalSourceDocument[] = [];

        for (const work of works) {
          const abstractText = this.rebuildOpenAlexAbstract(
            work.abstract_inverted_index,
          );
          if (!abstractText || abstractText.length < 60) continue;

          docs.push({
            id: -Math.abs(
              this.hashString(work.id || work.display_name || `${docs.length}`),
            ),
            title: work.display_name || 'OpenAlex work',
            content: abstractText,
            sourceType: 'web',
            url: work.primary_location?.landing_page_url || work.id,
            provider: 'openalex',
          });
        }
        return docs;
      },
    };
  }

  private createSemanticScholarProvider(): SearchProvider {
    return {
      name: 'semantic_scholar',
      search: async (
        query: string,
        limit: number,
      ): Promise<ExternalSourceDocument[]> => {
        const contact =
          process.env.CONTACT_EMAIL || 'prototipo-tesis@localhost';
        const url = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(query)}&limit=${Math.min(limit, 5)}&fields=title,abstract,url,year`;
        try {
          const response = await axios.get(url, {
            timeout: 12000,
            headers: { 'User-Agent': `PrototipoTesis/1.0 (mailto:${contact})` },
          });
          const payload = response.data as {
            data?: Array<{
              paperId?: string;
              title?: string;
              abstract?: string;
              url?: string;
              year?: number;
            }>;
          };
          const rows = payload.data || [];
          const docs: ExternalSourceDocument[] = [];
          for (const row of rows) {
            const abstract = (row.abstract || '').trim();
            if (abstract.length < 80) continue;
            const title = row.title || 'Paper (Semantic Scholar)';
            const paperUrl =
              row.url ||
              (row.paperId
                ? `https://www.semanticscholar.org/paper/${row.paperId}`
                : undefined);
            docs.push({
              id: -Math.abs(
                this.hashString(row.paperId || title + abstract.slice(0, 40)),
              ),
              title: row.year ? `${title} (${row.year})` : title,
              content: abstract,
              sourceType: 'web',
              url: paperUrl,
              provider: 'semantic_scholar',
            });
          }
          return docs;
        } catch {
          return [];
        }
      },
    };
  }

  private createSerpApiGoogleScholarProvider(): SearchProvider {
    const apiKey = process.env.SERPAPI_KEY;
    if (!apiKey) {
      // ← CORRECCIÓN: async añadido
      return { name: 'serpapi_google_scholar', search: async () => [] };
    }
    return {
      name: 'serpapi_google_scholar',
      search: async (
        query: string,
        limit: number,
      ): Promise<ExternalSourceDocument[]> => {
        const url = `https://serpapi.com/search.json?engine=google_scholar&q=${encodeURIComponent(query)}&hl=es&num=${Math.min(limit, 5)}&api_key=${encodeURIComponent(apiKey)}`;
        try {
          const response = await axios.get(url, { timeout: 12000 });
          const payload = response.data as {
            organic_results?: Array<{
              title?: string;
              link?: string;
              snippet?: string;
            }>;
          };
          const results = payload.organic_results || [];
          return results
            .filter((item) => (item.snippet || '').trim().length > 50)
            .map((item, idx) => ({
              id: -Math.abs(
                this.hashString(`${item.link || ''}-scholar-${idx}`),
              ),
              title: item.title || 'Google Scholar (vía SerpAPI)',
              content: item.snippet || '',
              sourceType: 'web' as const,
              url: item.link,
              provider: 'serpapi_google_scholar' as const,
            }));
        } catch {
          return [];
        }
      },
    };
  }

  private createSerpApiProvider(): SearchProvider {
    const apiKey = process.env.SERPAPI_KEY;
    if (!apiKey) {
      // ← CORRECCIÓN: async añadido
      return { name: 'serpapi', search: async () => [] };
    }
    return {
      name: 'serpapi',
      search: async (
        query: string,
        limit: number,
      ): Promise<ExternalSourceDocument[]> => {
        const url = `https://serpapi.com/search.json?engine=google&q=${encodeURIComponent(query)}&num=${limit}&hl=es&api_key=${encodeURIComponent(apiKey)}`;
        const response = await axios.get(url, { timeout: 7000 });
        const payload = response.data as {
          organic_results?: Array<{
            title?: string;
            link?: string;
            snippet?: string;
          }>;
        };
        const results = payload.organic_results || [];
        return results
          .filter((item) => (item.snippet || '').trim().length > 60)
          .map((item, idx) => ({
            id: -Math.abs(this.hashString(`${item.link || ''}-${idx}`)),
            title: item.title || 'Resultado web',
            content: item.snippet || '',
            sourceType: 'web',
            url: item.link,
            provider: 'serpapi',
          }));
      },
    };
  }

  extractSearchQuery(text: string): string {
    const BLOCKLIST = new Set([
      'universidad',
      'metropolitana',
      'facultad',
      'escuela',
      'instituto',
      'carrera',
      'ingenieria',
      'administracion',
      'ecuador',
      'quito',
      'guayaquil',
      'cuenca',
      'colombia',
      'peru',
      'mexico',
      'espana',
      'latinoamerica',
      'america',
      'nacional',
      'trabajo',
      'titulacion',
      'grado',
      'pregrado',
      'posgrado',
      'maestria',
      'doctorado',
      'tesis',
      'informe',
      'proyecto',
      'autor',
      'tutor',
      'director',
      'periodo',
      'fecha',
      'capitulo',
      'introduccion',
      'conclusion',
      'resumen',
      'abstract',
      'contenido',
      'tabla',
      'figura',
      'anexo',
      'bibliografia',
      'referencias',
      'indice',
      'pagina',
      'segun',
      'dicho',
      'dichos',
      'misma',
      'mismo',
      'donde',
      'cuando',
      'tambien',
      'ademas',
      'embargo',
      'traves',
      'existe',
      'pueden',
      'tiene',
      'tienen',
      'hacer',
      'parte',
      'forma',
      'medio',
      'nivel',
      'tanto',
      'cuanto',
      'entre',
      'desde',
      'hasta',
      'sobre',
      'despues',
      'antes',
      'través',
      'después',
      'podría',
      'podrian',
      'debería',
    ]);

    const withoutProperNouns = text
      .replace(/([.!?]\s+)[A-ZÁÉÍÓÚÜÑ][a-záéíóúüñ]+/g, '$1__SENTENCE_START__')
      .replace(/\b[A-ZÁÉÍÓÚÜÑ][a-záéíóúüñ]{2,}\b/g, '')
      .replace(/__SENTENCE_START__/g, '');

    const cleaned = cleanText(withoutProperNouns);

    const tokens = cleaned
      .split(/\s+/)
      .filter((t) => t.length >= 5)
      .filter((t) => !BLOCKLIST.has(t))
      .filter((t) => !/^\d+$/.test(t))
      .filter((t) => !/^[ivxlcdm]+$/i.test(t));

    const freq = new Map<string, number>();
    for (const t of tokens) freq.set(t, (freq.get(t) ?? 0) + 1);

    const repeated = [...freq.entries()]
      .filter(([, count]) => count >= 2)
      .sort((a, b) => b[1] - a[1])
      .map(([term]) => term);

    const singles = [...freq.entries()]
      .filter(([, count]) => count === 1)
      .sort((a, b) => b[0].length - a[0].length)
      .map(([term]) => term);

    const combined = Array.from(new Set([...repeated, ...singles])).slice(0, 8);

    if (combined.length === 0) {
      const emergency = cleanText(text)
        .split(/\s+/)
        .filter((t) => t.length >= 5)
        .slice(0, 5);
      return emergency.join(' ');
    }

    return combined.join(' ');
  }

  private rebuildOpenAlexAbstract(
    invertedIndex?: Record<string, number[]>,
  ): string {
    if (!invertedIndex) return '';
    const positionToWord: Array<{ pos: number; word: string }> = [];
    Object.entries(invertedIndex).forEach(([word, positions]) => {
      positions.forEach((pos) => positionToWord.push({ pos, word }));
    });
    positionToWord.sort((a, b) => a.pos - b.pos);
    return positionToWord.map((entry) => entry.word).join(' ');
  }

  private deduplicateByUrlOrContent(
    docs: ExternalSourceDocument[],
  ): ExternalSourceDocument[] {
    const unique = new Map<string, ExternalSourceDocument>();
    docs.forEach((doc) => {
      const key = doc.url
        ? `url:${doc.url}`
        : `content:${cleanText(doc.content).slice(0, 180)}`;
      if (!unique.has(key)) unique.set(key, doc);
    });
    return Array.from(unique.values());
  }

  private hashString(value: string): number {
    let hash = 0;
    for (let i = 0; i < value.length; i += 1) {
      hash = (hash << 5) - hash + value.charCodeAt(i);
      hash |= 0;
    }
    return hash;
  }
}
