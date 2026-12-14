import { z } from 'zod';

export const ReportPeriodsResponse = z.object({
  /** meses AAAA-MM disponíveis, do mais recente ao mais antigo */
  months: z.array(z.string()),
  /** mês sugerido: o último fechado (ou o atual, se for o único) */
  default: z.string(),
});
export type ReportPeriodsResponse = z.infer<typeof ReportPeriodsResponse>;
