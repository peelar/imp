// What the imp remembers, as a knowledge graph in one person's Durable Object: the same graph the host keeps with the
// reference memory server (host/src/memory/server-memory.d.ts says what each change skips or refuses), under one key
// of the object's storage. Each change reads, changes and writes the graph with no await between, and the object runs
// one such block at a time, so two changes can't lose each other.
import type { Graph } from "../../host/src/memory/memory.ts";
import { arr, compile, obj, str } from "@earendil-works/pi-schema";

const KEY = "memory";

/** The graph as it is kept. Objects stay open: a later release may keep more about an entity. */
const keptGraph = compile(
  obj(
    {
      entities: arr(
        obj(
          { name: str(), entityType: str(), observations: arr(str()) },
          { open: true }
        )
      ),
      relations: arr(
        obj({ from: str(), to: str(), relationType: str() }, { open: true })
      ),
    },
    { open: true }
  )
);

type KnowledgeGraph = Awaited<ReturnType<Graph["readGraph"]>>;

type Relation = KnowledgeGraph["relations"][number];

/** What makes a relation the same as another: its ends and its type. */
const relationKey = (r: Relation) =>
  JSON.stringify([r.from, r.to, r.relationType]);

/** The ones of `added` that `kept` lacks, each once, in their order. */
function newOnes<T>(
  kept: readonly T[],
  added: readonly T[],
  keyOf: (item: T) => string
) {
  const seen = new Set(kept.map(keyOf));

  return added.filter((item) => {
    const key = keyOf(item);
    const fresh = !seen.has(key);

    seen.add(key);

    return fresh;
  });
}

const has = (text: string, query: string) =>
  text.toLowerCase().includes(query.toLowerCase());

export function objectGraph(storage: DurableObjectStorage): Graph {
  /** The graph kept; an empty one before the first change, or when what is kept isn't one. */
  const read = (): KnowledgeGraph => {
    const kept = storage.kv.get(KEY);

    return keptGraph.check(kept) ? kept : { entities: [], relations: [] };
  };

  /** Runs one change on the graph and keeps the result. */
  const change = <T>(work: (graph: KnowledgeGraph) => T): T => {
    const graph = read();
    const result = work(graph);

    storage.kv.put(KEY, graph);

    return result;
  };

  const entity = (graph: KnowledgeGraph, name: string) => {
    const found = graph.entities.find((e) => e.name === name);

    if (!found) {
      throw new Error(`Entity with name ${name} not found`);
    }

    return found;
  };

  return {
    readGraph: async () => read(),
    createEntities: async (entities) =>
      change((graph) => {
        const made = newOnes(graph.entities, entities, (e) => e.name);

        graph.entities.push(...made);

        return made;
      }),
    createRelations: async (relations) =>
      change((graph) => {
        for (const r of relations) {
          entity(graph, r.from);
          entity(graph, r.to);
        }

        const made = newOnes(graph.relations, relations, relationKey);

        graph.relations.push(...made);

        return made;
      }),
    addObservations: async (observations) =>
      change((graph) =>
        observations.map(({ entityName, contents }) => {
          const found = entity(graph, entityName);
          const added = newOnes(found.observations, contents, String);

          found.observations.push(...added);

          return { entityName, addedObservations: added };
        })
      ),
    deleteEntities: async (names) =>
      change((graph) => deleteNames(graph, names)),
    deleteObservations: async (deletions) =>
      change((graph) => deleteFacts(graph, deletions)),
    searchNodes: async (query, options = {}) =>
      search(read(), query, options.limit),
  };
}

/** Deletes entities, and the relations that touch them. */
function deleteNames(graph: KnowledgeGraph, names: string[]) {
  const kept = new Set(graph.entities.map((e) => e.name));
  const deleted = names.filter((name) => kept.has(name));
  const gone = new Set(names);

  graph.entities = graph.entities.filter((e) => !gone.has(e.name));
  graph.relations = graph.relations.filter(
    (r) => !gone.has(r.from) && !gone.has(r.to)
  );

  return { deleted, notFound: names.filter((name) => !kept.has(name)) };
}

type Deletions = Parameters<Graph["deleteObservations"]>[0];

/** Deletes facts of entities; an entity that isn't there is missing. */
function deleteFacts(graph: KnowledgeGraph, deletions: Deletions) {
  let deletedCount = 0;
  const missingEntities: string[] = [];

  const byName = new Map(graph.entities.map((e) => [e.name, e]));

  for (const { entityName, observations } of deletions) {
    const found = byName.get(entityName);

    if (found) {
      const dropped = new Set(observations);
      const kept = found.observations.filter((fact) => !dropped.has(fact));

      deletedCount += found.observations.length - kept.length;
      found.observations = kept;
    } else {
      missingEntities.push(entityName);
    }
  }

  return { deletedCount, missingEntities };
}

/** The entities a query names, at most `limit`, with every relation that touches one. */
function search(graph: KnowledgeGraph, query: string, limit?: number) {
  const entities = graph.entities
    .filter(
      (e) =>
        has(e.name, query) ||
        has(e.entityType, query) ||
        e.observations.some((fact) => has(fact, query))
    )
    .slice(0, limit);

  const names = new Set(entities.map((e) => e.name));

  return {
    entities,
    relations: graph.relations.filter(
      (r) => names.has(r.from) || names.has(r.to)
    ),
  };
}
