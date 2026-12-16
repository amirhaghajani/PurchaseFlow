# Start with an initial Python image
FROM python:3.14-slim

# Set the working directory inside the container
WORKDIR /app

# Install uv
RUN pip install --no-cache-dir uv==0.13.9

# Copy dependency configuration first
COPY pyproject.toml uv.lock ./

# Install dependencies without installing the project itself
RUN uv sync --locked --no-install-project

# Copy application source code
COPY app ./app

# Make the virtual environment executable available
ENV PATH="/app/.venv/bin:$PATH"

# Start the FastAPI application
CMD [ "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000" ]