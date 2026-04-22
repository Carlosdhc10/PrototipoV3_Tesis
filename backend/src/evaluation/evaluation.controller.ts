import { Controller, Get } from '@nestjs/common';
import { EvaluationService } from './evaluation.service';

@Controller('evaluation')
export class EvaluationController {
  constructor(private readonly evaluationService: EvaluationService) {}

  /**
   * Genera un reporte completo de evaluación del sistema.
   * Incluye precisión, recall, F1, estilometría y rendimiento.
   *
   * GET http://localhost:3000/evaluation/report
   */
  @Get('report')
  generateReport() {
    return this.evaluationService.generateReport();
  }
}