import type { Post } from './posts';
import serif400 from '@fontsource/noto-serif-tc/400.css?url';
import serif700 from '@fontsource/noto-serif-tc/700.css?url';
import kai400 from '@fontsource/lxgw-wenkai-tc/400.css?url';
import kai700 from '@fontsource/lxgw-wenkai-tc/700.css?url';
import iansui400 from '@fontsource/iansui/400.css?url';

export const postFontCss: Record<NonNullable<Post['data']['font']>, string[]> = {
  serif: [serif400, serif700],
  kai: [kai400, kai700],
  iansui: [iansui400],
};
