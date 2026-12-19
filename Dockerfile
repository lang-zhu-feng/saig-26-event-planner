FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PYTHONUTF8=1 HOST=127.0.0.1 PORT=8626 SAIG_DATA=/data
WORKDIR /studio
COPY requirements.txt .
RUN apt-get update && apt-get install -y --no-install-recommends fonts-noto-cjk && rm -rf /var/lib/apt/lists/* \
    && pip install --no-cache-dir -r requirements.txt \
    && useradd --uid 10001 --create-home studio && install -d -o studio -g studio -m 700 /data
COPY server.py settings.py base.py brief.py deepseek_local.py review.py geometry.py validation.py visual.py ./
COPY index.html review.html app.js core.js desk.js forms.js intake.js venue.js review.js studio.css style.css ./
USER studio
VOLUME ["/data"]
EXPOSE 8626
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD python -c "import os,json,http.client as h;c=h.HTTPConnection('127.0.0.1',int(os.environ['PORT']),timeout=3);c.request('GET','/health');assert json.load(c.getresponse())['ok']"
CMD ["python","-B","server.py"]
