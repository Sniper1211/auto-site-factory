import { eq } from 'drizzle-orm';
import { ScoreOpportunityPayloadSchema } from '@asf/contracts';
import { runOpportunityScoringAgent } from '@asf/agents';
import { opportunities, keywords as keywordsTable, type Database, type Job, type Opportunity } from '@asf/db';
import type { WorkflowContext } from './context';

/** Job handler: SCORE_OPPORTUNITY → deterministic/mock or LLM scorer → opportunities row. */
export async function handleScoreOpportunity(
  ctx: WorkflowContext,
  job: Job,
): Promise<Record<string, unknown>> {
  const payloadResult = ScoreOpportunityPayloadSchema.safeParse(job.payload);
  if (!payloadResult.success) throw new Error('Invalid score_opportunity payload');
  const payload = payloadResult.data;

  let keywordId = payload.keywordId;
  if (!keywordId && payload.opportunityId) {
    const opp = await ctx.db.select().from(opportunities).where(eq(opportunities.id, payload.opportunityId)).limit(1);
    if (!opp[0]) throw new Error(`Opportunity not found: ${payload.opportunityId}`);
    keywordId = opp[0].keywordId;
  }
  if (!keywordId) throw new Error('keywordId or opportunityId required');

  const kw = await ctx.db.select().from(keywordsTable).where(eq(keywordsTable.id, keywordId)).limit(1);
  if (!kw[0]) throw new Error(`Keyword not found: ${keywordId}`);

  const scored = await runOpportunityScoringAgent({
    db: ctx.db,
    llm: ctx.llm,
    workspaceId: job.workspaceId,
    projectId: job.projectId,
    jobId: job.id,
    keyword: kw[0],
  });
  const output = scored.output;

  const inserted = await ctx.db
    .insert(opportunities)
    .values({
      workspaceId: job.workspaceId,
      keywordId: kw[0].id,
      decision: output.decision,
      score: output.score.toFixed(2),
      subscores: output.subscores as unknown as Record<string, unknown>,
      rationale: output.rationale,
      businessModel: output.business_model,
      buildScope: output.estimated_build_scope as Record<string, unknown>,
      riskFlags: output.risk_flags,
      missingData: output.missing_data,
      evaluatedAt: new Date(),
    })
    .returning();

  return {
    opportunityId: inserted[0].id,
    keywordId: kw[0].id,
    decision: output.decision,
    score: output.score,
    agentRunId: scored.runId,
  };
}

export async function getLatestOpportunityForKeyword(
  db: Database,
  keywordId: string,
): Promise<Opportunity | undefined> {
  const rows = await db
    .select()
    .from(opportunities)
    .where(eq(opportunities.keywordId, keywordId))
    .orderBy(opportunities.evaluatedAt)
    .limit(50);
  return rows[rows.length - 1];
}
