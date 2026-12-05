import { IsUrl, ValidateIf } from 'class-validator';

/** The intro-video LINK field (YouTube / Vimeo / direct URL). Empty is fine; a typed value must be a full URL. */
export class PromoLinkSchema {
  @ValidateIf((o: PromoLinkSchema) => !!o.promoVideoUrl)
  @IsUrl({ require_protocol: true }, { message: 'The intro video link must start with https://' })
  promoVideoUrl!: string;
}
