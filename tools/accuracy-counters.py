"""Instrument the private Rapfi extraction for #645. Run once before building."""
from pathlib import Path
import sys

root = Path(sys.argv[1]) / 'Rapfi'


def edit(file, before, after):
    path = root / file
    source = path.read_text()
    if source.count(before) != 1:
        raise ValueError(f'Unexpected Rapfi revision in {file}: {before}')
    path.write_text(source.replace(before, after))


# Preserve the first stop even if another thread issues YXSTOP during shutdown.
edit('search/searchengine.h', 'void stopThinking() { terminate.store(true, std::memory_order_relaxed); }',
     '''std::atomic<const char *> stopReason {nullptr};
    void stopThinking(const char *reason = "external") {
        const char *empty = nullptr;
        stopReason.compare_exchange_strong(empty, reason);
        terminate.store(true, std::memory_order_relaxed);
    }''')
engine = 'search/searchengine.cpp'
edit(engine, 'ctx.reset(options, inPonder);', '''stopReason.store(nullptr);
    ctx.reset(options, inPonder);''')
edit(engine, 'if (options.maxNodes && engine->nodesSearched() >= options.maxNodes\n        ||',
     '''const bool atNodes = options.maxNodes && engine->nodesSearched() >= options.maxNodes;
    if (atNodes ||''')
edit(engine, 'engine->stopThinking();', 'engine->stopThinking(atNodes ? "nodes" : "time");')
edit(engine, 'if (tryTrivialBestmove(main))\n        return;', '''if (tryTrivialBestmove(main)) {
        stopReason.store("trivial");
        return;
    }''')
ab = 'search/ab/search.cpp'
for preceding, reason in [('SearchCfg.numIterationAfterMate)', 'mate'),
                          ('SearchCfg.numIterationAfterSingularRoot) {\n                ctx.markPonderingAvailable();', 'singular'),
                          ('// Start pondering after foreground searching naturally ended\n                ctx.markPonderingAvailable();', 'managed')]:
    edit(ab, preceding + '\n                th.engine.stopThinking();',
         preceding + f'\n                th.engine.stopThinking("{reason}");')

# This callback runs after searchMain joins the helpers, before the coordinate.
# Trivial paths bypass timectl.init and could otherwise reuse the previous clock.
edit('command/gomocup.cpp', 'sendActionAndUpdateBoard(Search::Engine.ctx.resultAction,',
     '''const char *reason = Search::Engine.stopReason.load();
            const bool trivial = reason && std::string(reason) == "trivial";
            std::cout << "MESSAGE GVN_FINAL " << Search::Engine.nodesSearched() << " "
                      << (trivial ? 0 : Search::Engine.ctx.timectl.elapsed()) << " "
                      << (reason ? reason : "other") << std::endl;
            sendActionAndUpdateBoard(Search::Engine.ctx.resultAction,''')
