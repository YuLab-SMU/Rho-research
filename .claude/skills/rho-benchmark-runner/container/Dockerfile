FROM node:22-bookworm-slim

ARG RHO_VERSION=0.5.14
ARG CLAUDE_CODE_VERSION=2.1.341

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y --no-install-recommends \
    bash \
    ca-certificates \
    curl \
    g++ \
    git \
    locales \
    make \
    procps \
    python3 \
    python3-pip \
    r-base-core \
    r-base-dev \
    r-cran-jsonlite \
  && sed -i 's/^# *en_US.UTF-8 UTF-8/en_US.UTF-8 UTF-8/' /etc/locale.gen \
  && locale-gen en_US.UTF-8 \
  && rm -rf /var/lib/apt/lists/*

ENV LANG=en_US.UTF-8 \
    LC_ALL=en_US.UTF-8 \
    TIKTOKEN_CACHE_DIR=/opt/rho-bench/tiktoken-cache

RUN npm install -g \
    "@rho-workspace/rho@${RHO_VERSION}" \
    "@anthropic-ai/claude-code@${CLAUDE_CODE_VERSION}" \
  && npm cache clean --force

# Verify pinned tools and headless R PNG generation at build time.
RUN rho --version \
  && claude --version \
  && Rscript --version \
  && python3 --version \
  && Rscript -e 'library(jsonlite); png("/tmp/sanity.png", width=400, height=300); plot(1:5); dev.off(); stopifnot(file.info("/tmp/sanity.png")$size > 1000); unlink("/tmp/sanity.png")'

# Complete offline Python + R/Bioconductor computational biology stack for isolated benchmark runs.
RUN apt-get update && apt-get install -y --no-install-recommends \
    libcairo2-dev \
    libfontconfig1-dev \
    libfreetype6-dev \
    libpng-dev \
    pkg-config \
    python3-anndata \
    python3-h5py \
    python3-matplotlib \
    python3-numpy \
    python3-openpyxl \
    python3-pandas \
    python3-scipy \
    python3-statsmodels \
    r-bioc-annotationdbi \
    r-bioc-biocparallel \
    r-bioc-deseq2 \
    r-bioc-go.db \
    r-bioc-gosemsim \
    r-bioc-keggrest \
    r-bioc-qvalue \
    r-cran-biocmanager \
    r-cran-broom \
    r-cran-bslib \
    r-cran-data.table \
    r-cran-dplyr \
    r-cran-fs \
    r-cran-gdtools \
    r-cran-ggforce \
    r-cran-ggplot2 \
    r-cran-ggraph \
    r-cran-ggrepel \
    r-cran-htmlwidgets \
    r-cran-httr \
    r-cran-igraph \
    r-cran-multcomp \
    r-cran-pheatmap \
    r-cran-polyclip \
    r-cran-readr \
    r-cran-readxl \
    r-cran-rmarkdown \
    r-cran-sass \
    r-cran-systemfonts \
    r-cran-tidygraph \
    r-cran-tidyr \
    r-cran-tweenr \
    r-cran-viridis \
  && rm -rf /var/lib/apt/lists/*

# Install tiktoken 0.12.0 and pre-cache o200k_base BPE encoding for offline boundary tokenization.
RUN mkdir -p /opt/rho-bench/tiktoken-cache \
  && pip3 install --break-system-packages --no-cache-dir tiktoken==0.12.0 \
  && python3 -c "import tiktoken; enc = tiktoken.get_encoding('o200k_base'); assert len(enc.encode('Rho isolated benchmark')) > 0" \
  && chmod -R a+rX /opt/rho-bench/tiktoken-cache

# Install clusterProfiler using a time-frozen Posit CRAN snapshot matched to Debian Bookworm R 4.2 / Bioc 3.16,
# and pre-cache common KEGG organism pathway tables for 100% offline enrichment.
RUN mkdir -p /opt/rho-bench/kegg-cache \
  && Rscript -e 'options(repos = c(CRAN = "https://packagemanager.posit.co/cran/2023-04-20"), Ncpus = 4L); BiocManager::install("clusterProfiler", dependencies = c("Depends", "Imports"), update = FALSE, ask = FALSE)' \
  && Rscript -e 'for (sp in c("pau", "eco", "hsa", "mmu", "sce")) { k <- clusterProfiler::download_KEGG(sp); saveRDS(k, file.path("/opt/rho-bench/kegg-cache", paste0(sp, ".rds"))) }' \
  && chmod -R a+rX /opt/rho-bench/kegg-cache \
  && printf '%s\n' \
    'local({' \
    '  setHook(packageEvent("clusterProfiler", "onLoad"), function(...) {' \
    '    ns <- asNamespace("clusterProfiler")' \
    '    if (exists("download.KEGG.Path", envir = ns, inherits = FALSE)) {' \
    '      orig <- get("download.KEGG.Path", envir = ns, inherits = FALSE)' \
    '      tryCatch({' \
    '        unlockBinding("download.KEGG.Path", ns)' \
    '        assign("download.KEGG.Path", function(species) {' \
    '          f <- file.path("/opt/rho-bench/kegg-cache", paste0(species, ".rds"))' \
    '          if (file.exists(f)) return(readRDS(f))' \
    '          orig(species)' \
    '        }, envir = ns)' \
    '        lockBinding("download.KEGG.Path", ns)' \
    '      }, error = function(e) NULL)' \
    '    }' \
    '  })' \
    '})' >> /etc/R/Rprofile.site \
  && python3 -c "import numpy, pandas, scipy, statsmodels, openpyxl, matplotlib, h5py, anndata, tiktoken" \
  && Rscript -e "library(readxl); library(multcomp); library(ggplot2); library(dplyr); library(broom); library(DESeq2); library(clusterProfiler); stopifnot(nrow(clusterProfiler::download_KEGG('pau')\$KEGGPATHID2NAME) > 100)"

# Use a dedicated non-root user so Claude Code runs cleanly without root restrictions.
RUN userdel -r node 2>/dev/null || true \
  && useradd -m -u 1000 -s /bin/bash bench

RUN mkdir -p /opt/rho-bench /input /out
COPY pretool-guard.mjs trial-ledger.mjs entrypoint.mjs domain-check.mjs entrypoint-ab.mjs bixbench-grade.mjs entrypoint-story.mjs story-grade.mjs entrypoint-revisability.mjs revisability-grade.mjs /opt/rho-bench/
RUN chmod 0555 /opt/rho-bench/*.mjs

# Optional local pack:local tarball overlay (preserves all cached OS/R/Bioconductor/Python layers above).
COPY .local-pkg/ /tmp/local-pkg/
RUN if ls /tmp/local-pkg/*.tgz >/dev/null 2>&1; then \
      rm -rf /usr/local/lib/node_modules/@rho-workspace/rho \
      && npm install -g --no-audit --no-fund /tmp/local-pkg/*.tgz \
      && npm cache clean --force \
      && rho --version; \
    fi \
  && rm -rf /tmp/local-pkg

USER bench
WORKDIR /home/bench

ENTRYPOINT ["node", "/opt/rho-bench/entrypoint.mjs"]
