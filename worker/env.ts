export interface Env {
  GENERATION_STATE: DurableObjectNamespace;
  GENERATIONS?: R2Bucket;
  ASSETS?: Fetcher;
  FAL_KEY?: string;
  APP_SECRET?: string;
  APP_ORIGIN: string;
  GENERATION_ENABLED: string;
  ACCEPT_NEW_GENERATIONS?: string;
  ACCEPT_NEW_CHECKOUTS?: string;
  GENERATION_PROVIDER?: string;
  MOSS_API_KEY?: string;
  MOSS_MODEL_ID?: string;
  GENERATION_QUEUE?: Queue<GenerationQueueMessage>;
  DAILY_PIXEL_LIMIT: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET?: string;
  STARTER_OBSERVATION?: string;
  FREE_DAILY_CALL_LIMIT?: string;
  LOCAL_DEV?: string;
  AUTH_ENABLED?: string;
  EMAIL?: SendEmail;
  AUTH_EMAIL_FROM?: string;
  ADMIN_EMAIL?: string;
  GSC_SERVICE_ACCOUNT_JSON?: string;
  GSC_SITE_URL?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_PRICE_CREDIT_PACK_30?: string;
  STRIPE_PRICE_PRO_MONTHLY_80?: string;
  STRIPE_PRICE_PRO_ANNUAL_800?: string;
}

export type GenerationQueueMessage = {
  intentId: string;
  reservationId: string;
  requestId: string;
  owner: string;
  userId?: string;
  preview: boolean;
  prompt: string;
  mode: 'text' | 'layout';
  size: 'square' | 'portrait' | 'landscape';
  width: number;
  height: number;
  seed?: number;
  steps: number;
  guidanceScale: number;
};
