import {
  BadRequestException,
  Controller,
  Post,
  UploadedFile,
  UploadedFiles,
  UseInterceptors,
  Body,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { DocumentsService } from './documents.service';
import { UploadDocumentDto } from './upload-document.dto';
import {
  AnalysisService,
  type AnalysisResponse,
} from '../analysis/analysis.service';

export type BatchAnalysisResult = {
  index: number;
  fileName: string;
  title: string;
  status: 'ok' | 'error';
  result?: AnalysisResponse;
  error?: string;
};

@Controller('documents')
export class DocumentsController {
  constructor(
    private readonly documentsService: DocumentsService,
    private readonly analysisService: AnalysisService,
  ) {}

  // ── Endpoint existente: 1 solo archivo ────────────────────────────────────
  @Post('upload')
  @UseInterceptors(
    FileInterceptor('file', {
      dest: './uploads',
      limits: { fileSize: 10_000_000 }, // 10 MB
    }),
  )
  async uploadFile(
    @UploadedFile() file: Express.Multer.File,
    @Body() body: UploadDocumentDto,
  ): Promise<AnalysisResponse> {
    if (!body?.title?.trim()) {
      throw new BadRequestException('El titulo es obligatorio');
    }

    const { userId, title } = body;
    const savedDocument = await this.documentsService.saveDocument(
      file,
      userId,
      title.trim(),
    );

    return this.analysisService.analyzeDocument(savedDocument.id);
  }

  // ── Endpoint nuevo: hasta 10 archivos ────────────────────────────────────
  // Recibe: files[] (campo "files"), userId, titles (JSON array de strings)
  @Post('upload-batch')
  @UseInterceptors(
    FilesInterceptor('files', 10, {
      dest: './uploads',
      limits: { fileSize: 10_000_000 }, // 10 MB por archivo
    }),
  )
  async uploadBatch(
    @UploadedFiles() files: Express.Multer.File[],
    @Body() body: { userId: string; titles: string },
  ): Promise<BatchAnalysisResult[]> {
    if (!files || files.length === 0) {
      throw new BadRequestException('Debes enviar al menos un archivo PDF');
    }

    // titles viene como JSON string desde el FormData
    let titles: string[] = [];
    try {
      titles = JSON.parse(body.titles || '[]');
    } catch {
      throw new BadRequestException(
        'El campo titles debe ser un JSON array de strings',
      );
    }

    if (titles.length !== files.length) {
      throw new BadRequestException(
        `Se recibieron ${files.length} archivo(s) pero ${titles.length} título(s). Deben coincidir.`,
      );
    }

    const userId = Number(body.userId);
    if (!userId || isNaN(userId)) {
      throw new BadRequestException('userId inválido');
    }

    // Procesar todos en paralelo — cada uno devuelve ok o error sin romper los demás
    const results = await Promise.allSettled(
      files.map(async (file, index) => {
        const title = (titles[index] || '').trim();
        if (!title) {
          throw new Error(`El título del archivo ${index + 1} es obligatorio`);
        }

        const savedDocument = await this.documentsService.saveDocument(
          file,
          userId,
          title,
        );

        const analysis = await this.analysisService.analyzeDocument(
          savedDocument.id,
        );
        return { file, title, analysis };
      }),
    );

    return results.map((result, index) => {
      const fileName = files[index]?.originalname || `archivo-${index + 1}`;
      const title = (titles[index] || '').trim() || fileName;

      if (result.status === 'fulfilled') {
        return {
          index,
          fileName,
          title,
          status: 'ok' as const,
          result: result.value.analysis,
        };
      } else {
        const msg =
          result.reason instanceof Error
            ? result.reason.message
            : String(result.reason);
        return {
          index,
          fileName,
          title,
          status: 'error' as const,
          error: msg,
        };
      }
    });
  }
}
