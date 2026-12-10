import os

from langchain_groq import ChatGroq
from langchain_core.prompts import ChatPromptTemplate
from langchain_core.output_parsers import StrOutputParser
from langchain_text_splitters import RecursiveCharacterTextSplitter


def get_llm():
    api_key = os.getenv("GROQ_API_KEY")
    if not api_key:
        raise ValueError("GROQ_API_KEY is missing. Add it to your .env file.")
    return ChatGroq(
        model="openai/gpt-oss-120b",
        groq_api_key=api_key,
        temperature=0.4,
    )


def split_transcript(transcript: str) -> list:
    splitter = RecursiveCharacterTextSplitter(
        chunk_size=3000,
        chunk_overlap=200,
    )
    return splitter.split_text(transcript)


def summarize(transcript: str) -> str:
    llm = get_llm()

    map_prompt = ChatPromptTemplate.from_messages([
        ("system", "Summarize this portion of a meeting transcript concisely."),
        ("human", "{text}"),
    ])
    map_chain = map_prompt | llm | StrOutputParser()

    chunks = split_transcript(transcript)
    chunk_summaries = [
        map_chain.invoke({"text": chunk}) for chunk in chunks
    ]
    combined = "\n\n".join(chunk_summaries)

    combine_prompt = ChatPromptTemplate.from_messages([
        (
            "system",
            """You are an expert meeting summarizer. Combine these partial summaries
            into one final professional meeting summary in bullet points.""",
        ),
        ("human", "{text}"),
    ])
    combine_chain = combine_prompt | llm | StrOutputParser()
    return combine_chain.invoke({"text": combined})


def generate_title(transcript: str) -> str:
    llm = get_llm()
    title_prompt = ChatPromptTemplate.from_messages([
        (
            "system",
            """Based on the meeting transcript, generate a short professional
            meeting title (maximum 8 words). Only return the title, nothing else.""",
        ),
        ("human", "{text}"),
    ])
    title_chain = title_prompt | llm | StrOutputParser()
    return title_chain.invoke({"text": transcript[:2000]})
