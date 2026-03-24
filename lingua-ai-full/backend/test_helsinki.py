from transformers import pipeline
print("Loading model... please wait 2-3 minutes on first run")
translator = pipeline("translation", model="Helsinki-NLP/opus-mt-en-fr")
result = translator("Artificial intelligence is changing the world.")
print("Result:", result[0]["translation_text"])
print("Helsinki-NLP is working!")