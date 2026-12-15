# Native interface variable fonts

The native interface families are self-hosted with Next.js local fonts so builds do not request Google CSS or font binaries. Full variable fonts retain the available glyph coverage; only Geist Sans is preloaded. The existing font variables, family choices and lazy loading of alternate themes are retained.

The six variable files are unmodified upstream Google Fonts repository assets under SIL Open Font License 1.1. Each family's copyright and license accompanies it in `*-variable-OFL.txt`. These files retain their own license and are not relicensed by the application.


The conflicts interface also self-hosts IBM Plex Mono in its original 400/500/600/700 weights. Its four unmodified static files carry `ibmplexmono-OFL.txt`.

| Local file | Upstream source | Git blob SHA |
| --- | --- | --- |
| IBMPlexMono-Regular.ttf | [google/fonts](https://github.com/google/fonts/blob/main/ofl/ibmplexmono/IBMPlexMono-Regular.ttf) | 0c9770d5183ba60dc4350d3e011b782a320761ae |
| IBMPlexMono-Medium.ttf | [google/fonts](https://github.com/google/fonts/blob/main/ofl/ibmplexmono/IBMPlexMono-Medium.ttf) | 33c546f68b6007a45a3f10e845523abb2db25399 |
| IBMPlexMono-SemiBold.ttf | [google/fonts](https://github.com/google/fonts/blob/main/ofl/ibmplexmono/IBMPlexMono-SemiBold.ttf) | 8f8998a139d8f61d3b96bdd3b512fca501a1f6b9 |
| IBMPlexMono-Bold.ttf | [google/fonts](https://github.com/google/fonts/blob/main/ofl/ibmplexmono/IBMPlexMono-Bold.ttf) | 17b406d221e7f27179344707bd543fb8470728ac |


| Local file | Upstream source | Git blob SHA |
| --- | --- | --- |
| Geist-Variable.ttf | [google/fonts](https://github.com/google/fonts/blob/main/ofl/geist/Geist[wght].ttf) | f63f0afc6390323715972b6645115485f37cc9f4 |
| GeistMono-Variable.ttf | [google/fonts](https://github.com/google/fonts/blob/main/ofl/geistmono/GeistMono[wght].ttf) | 173867dce0580ea751e4b9c558740d34f20ce549 |
| Lora-Variable.ttf | [google/fonts](https://github.com/google/fonts/blob/main/ofl/lora/Lora[wght].ttf) | ee1914c3746140523de2940d267ec2215bd85d5b |
| Lora-Italic-Variable.ttf | [google/fonts](https://github.com/google/fonts/blob/main/ofl/lora/Lora-Italic[wght].ttf) | e973ccf7e5c69a831090c729a0dc2c592f42f4cc |
| Fraunces-Variable.ttf | [google/fonts](https://github.com/google/fonts/blob/main/ofl/fraunces/Fraunces[SOFT,WONK,opsz,wght].ttf) | 8210f9488d3c732359a9292dd09aca3f2bae830e |
| JetBrainsMono-Variable.ttf | [google/fonts](https://github.com/google/fonts/blob/main/ofl/jetbrainsmono/JetBrainsMono[wght].ttf) | aa310be8b717fe3774f9444dd89d5f4101cc6d10 |
