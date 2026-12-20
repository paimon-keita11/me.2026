import asyncio
import json
import os

from .adaption_provider import ADAPTION_BASE_URL, AdaptionRateLimited, response_text

AI_MODE = os.getenv("COMMUNITY_AI_PROVIDER", "mock")


async def ask_adaption(instructions, data, *, stack_env):
    import adaption

    key = os.getenv("ADAPTION_API_KEY", "").strip()
    stack = os.getenv(stack_env, "").strip()
    if not key or not stack.startswith("stack/"):
        raise ValueError("Community AI is not configured")
    try:
        async with adaption.AsyncAdaption(api_key=key, base_url=ADAPTION_BASE_URL, timeout=30, max_retries=0) as client:
            response = await asyncio.wait_for(client.responses.create(
                model=stack, instructions=instructions, input=json.dumps(data, ensure_ascii=False),
                tools=[], tool_choice="none", store=False, agentic_memory=False, self_improvement=False,
                max_output_tokens=400,
            ), timeout=30)
            output = response_text(response)
            if output.startswith("```json\n") and output.endswith("```"):
                output = output.removeprefix("```json\n").removesuffix("```").strip()
            return json.loads(output.replace(key, "[REDACTED]"))
    except adaption.RateLimitError as error:
        raise AdaptionRateLimited(error.response.headers.get("Retry-After")) from None
    except (adaption.APIError, TypeError, AttributeError, TimeoutError):
        raise ValueError("Community AI request failed") from None
