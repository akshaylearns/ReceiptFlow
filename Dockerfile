FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 libgomp1 \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home --uid 10001 receiptflow \
    && mkdir /app/data && chown receiptflow:receiptflow /app/data
COPY requirements.txt .
RUN python -m pip install --no-cache-dir -r requirements.txt
COPY receiptflow/ receiptflow/
USER receiptflow
EXPOSE 8000
HEALTHCHECK --interval=20s --timeout=5s --start-period=30s --retries=4 CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health',timeout=4)"
CMD ["python", "-m", "uvicorn", "receiptflow.main:app", "--host", "0.0.0.0", "--port", "8000"]
