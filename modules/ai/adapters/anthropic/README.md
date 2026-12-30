# @gramstock/ai-anthropic

The provider port on Anthropic's Messages API, with the official SDK. It needs an API key, which the host takes from `GRAMSTOCK_AI_API_KEY`. `askAnthropic` sends one question and checks that the answer has the shape asked for; it logs nothing. `src/recipe.ts` holds what reading a recipe asks (K7): the fixed instructions, the message and the answer's shape. A call ends after 2 minutes, one retry included, or when its caller stops it. Its tests answer in place of the API.
