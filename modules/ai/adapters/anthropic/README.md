# @gramstock/ai-anthropic

The provider port on Anthropic's Messages API, with the official SDK. It needs an API key, which the host takes from `GRAMSTOCK_AI_API_KEY`. `askAnthropic` sends one question and checks that the answer has the shape asked for; it logs nothing. No helper uses it yet. Its tests answer in place of the API.
