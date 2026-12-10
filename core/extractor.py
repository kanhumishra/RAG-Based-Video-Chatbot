# Extract actionable items, decisions, and open questions from meeting transcripts.

import os

from langchain_groq import ChatGroq
from langchain_core.prompts import ChatPromptTemplate
from langchain_core.output_parsers import StrOutputParser
from langchain_core.runnables import RunnablePassthrough, RunnableLambda


def get_llm():
    api_key = os.getenv("GROQ_API_KEY")
    if not api_key:
        raise ValueError("GROQ_API_KEY is missing. Add it to your .env file.")
    return ChatGroq(
        model="openai/gpt-oss-120b",
        groq_api_key=api_key,
        temperature=0.2,
    )


def build_chain(system_prompt: str):
    llm = get_llm()
    prompt = ChatPromptTemplate.from_messages([
        ("system", system_prompt),
        ("human", "{text}"),
    ])
    return (
        RunnablePassthrough()
        | RunnableLambda(lambda x: {"text": x})
        | prompt
        | llm
        | StrOutputParser()
    )


def extract_action_items(transcript: str) -> str:
    chain = build_chain(
        """You are an expert meeting analyst. From the meeting transcript,
        extract all action items. For each provide:
        - Task description
        - Owner (who is responsible)
        - Deadline (if mentioned, otherwise write 'Not specified')

        Format as a numbered list. If none are found, say 'No action items found.'
        """
    )
    return chain.invoke(transcript)


def extract_key_decisions(transcript: str) -> str:
    chain = build_chain(
        """You are an expert meeting analyst. From the meeting transcript,
        extract all key decisions made. Format as a numbered list.
        If none are found, say 'No key decisions found.'
        """
    )
    return chain.invoke(transcript)


def extract_questions(transcript: str) -> str:
    chain = build_chain(
        """You are an expert meeting analyst. From the meeting transcript,
        extract all unresolved questions or topics needing follow-up.
        Format as a numbered list. If none are found, say 'No open questions found.'
        """
    )
    return chain.invoke(transcript)
