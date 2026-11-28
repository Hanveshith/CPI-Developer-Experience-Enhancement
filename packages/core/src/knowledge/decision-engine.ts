import { KnowledgeIndex, toKnowledgeSlice } from './index.js';
import type { KnowledgeSlice, NativeEvaluation, PatternRecommendation } from './types.js';

export interface RecommendInput {
  task: string;
  inputFormat?: 'xml' | 'json' | 'csv' | 'edi' | 'text' | 'unknown';
  outputFormat?: 'xml' | 'json' | 'csv' | 'edi' | 'text' | 'unknown';
}

interface DecisionRule {
  capability: string;
  match: (q: string, input: RecommendInput) => boolean;
  steps: PatternRecommendation['recommendedPattern']['steps'];
  summary: string;
  evaluated: NativeEvaluation[];
  groovy: PatternRecommendation['groovyDecision'];
  knowledgeIds: string[];
}

const RULES: DecisionRule[] = [
  {
    capability: 'json-to-xml-conversion',
    match: (q, inp) =>
      (inp.inputFormat === 'json' && inp.outputFormat === 'xml') ||
      /\bjson\b.*\bxml\b|\bjson\s+to\s+xml\b/i.test(q),
    summary: 'Use the native JSON to XML Converter step (optionally followed by XSLT Mapping or Content Modifier if restructuring is needed).',
    steps: [
      {
        role: 'Convert payload',
        artifact: 'JSON to XML Converter',
        catalogKey: 'ctype::FlowstepVariant/cname::JsonToXmlConverter',
        notes: 'Converts JSON to XML natively; enable virtual root element if the JSON lacks a single root key.',
      },
    ],
    evaluated: [
      {
        artifact: 'JSON to XML Converter',
        catalogKey: 'ctype::FlowstepVariant/cname::JsonToXmlConverter',
        suitable: true,
        suitability: 'suitable',
        reason: 'Native streaming/built-in converter designed specifically for JSON-to-XML conversion.',
        limitations: ['Configure rootElementName when JSON has multiple top-level keys or is a top-level array.'],
      },
      {
        artifact: 'Groovy Script (JsonSlurper + MarkupBuilder)',
        catalogKey: 'ctype::FlowstepVariant/cname::GroovyScript',
        suitable: false,
        suitability: 'unsuitable',
        reason: 'Unnecessary custom code when native JSON to XML Converter handles the conversion.',
        limitations: ['Materializes payload in memory and requires manual escaping.'],
      },
    ],
    groovy: {
      justified: false,
      reason: 'Native JSON to XML Converter handles JSON-to-XML conversion directly; pair with XSLT Mapping if target XML structure differs.',
    },
    knowledgeIds: ['cpi.conversion.format-converters', 'cpi.mapping.xslt'],
  },
  {
    capability: 'xml-transformation-or-mapping',
    match: (q, inp) =>
      (inp.inputFormat === 'xml' && inp.outputFormat === 'xml') ||
      /\b(xslt|message\s+mapping|xml\s+to\s+xml|restructur|lookup|\$batch)\b/i.test(q),
    summary:
      'Use native XSLT Mapping (1.0–3.0) or Message Mapping for structural XML-to-XML transformations, multi-source XML combination (via exchange properties + parse-xml), and OData $batch payload construction.',
    steps: [
      {
        role: 'Transform / combine XML payload',
        artifact: 'XSLT Mapping',
        catalogKey: 'ctype::FlowstepVariant/cname::XSLTMapping',
        notes: 'Declarative XML-to-XML transformation; exchange properties/headers are injected as <xsl:param/> and testable locally via xslt_run.',
      },
    ],
    evaluated: [
      {
        artifact: 'XSLT Mapping',
        catalogKey: 'ctype::FlowstepVariant/cname::XSLTMapping',
        suitable: true,
        suitability: 'suitable',
        reason: 'Standard, declarative XML-to-XML transformation supporting XSLT 1.0–3.0 and exchange property parameters.',
        limitations: ['Requires XML input; pair with JSON to XML Converter first when input is JSON.'],
      },
      {
        artifact: 'Message Mapping',
        catalogKey: 'ctype::FlowstepVariant/cname::MessageMapping',
        suitable: true,
        suitability: 'suitable',
        reason: 'Graphical XSD-to-XSD mapping (.mmap) when schemas are predefined.',
        limitations: ['Less flexible than XSLT for dynamic multi-source lookups or OData $batch envelopes.'],
      },
      {
        artifact: 'Groovy Script (XmlSlurper + MarkupBuilder)',
        catalogKey: 'ctype::FlowstepVariant/cname::GroovyScript',
        suitable: false,
        suitability: 'unsuitable',
        reason: 'Unnecessary custom code when XSLT Mapping or Message Mapping handles XML restructuring natively.',
        limitations: ['Harder to maintain and bypasses standard mapping artifacts.'],
      },
    ],
    groovy: {
      justified: false,
      reason: 'Native XSLT Mapping (or Message Mapping) handles structural XML transformations, lookups, and OData $batch XML generation without Groovy.',
    },
    knowledgeIds: ['cpi.mapping.xslt', 'cpi.mapping.message-mapping'],
  },
  {
    capability: 'split-and-gather',
    match: (q) =>
      /\bsplit(ter|ting)?\b|\bgather\b|\bmultiple records\b/i.test(q) ||
      (/\bbatch\b/i.test(q) && !/\$batch|api_batch_srv|batch\s+entity|batchchar/i.test(q)),
    summary: 'Use General Splitter or Iterating Splitter to split repeating records, process each chunk, and recombine with Gather (or Join + Gather for Multicast).',
    steps: [
      {
        role: 'Split composite payload',
        artifact: 'General Splitter',
        catalogKey: 'ctype::FlowstepVariant/cname::GeneralSplitter',
        notes: 'Preserves XML envelope; use Iterating Splitter (cname::Camel) if only the child element is needed.',
      },
      {
        role: 'Combine split responses',
        artifact: 'Gather',
        catalogKey: 'ctype::FlowstepVariant/cname::Gather',
        notes: 'Recombines split messages into a single payload.',
      },
    ],
    evaluated: [
      {
        artifact: 'General Splitter / Iterating Splitter',
        catalogKey: 'ctype::FlowstepVariant/cname::GeneralSplitter',
        suitable: true,
        suitability: 'suitable',
        reason: 'Native XPath/LineBreak splitting with streaming support.',
        limitations: ['Requires non-empty splitExprValue; converts JSON inputs via JSON to XML Converter first if XPath splitting is used.'],
      },
      {
        artifact: 'Gather',
        catalogKey: 'ctype::FlowstepVariant/cname::Gather',
        suitable: true,
        suitability: 'suitable',
        reason: 'Natively aggregates split or multicast branches.',
        limitations: [],
      },
    ],
    groovy: {
      justified: false,
      reason: 'Native Splitters and Gather handle record splitting and recombination without custom Groovy loops.',
    },
    knowledgeIds: ['cpi.splitting.splitter-gather-aggregator'],
  },
  {
    capability: 'content-based-routing',
    match: (q) => /\broute\b|\brouter\b|\bbranch\b|\bcondition(s|al)?\b/i.test(q),
    summary: 'Use Router (ExclusiveGateway) with XML (XPath) or NonXML (Camel Simple) conditions and one mandatory default route.',
    steps: [
      {
        role: 'Branch flow',
        artifact: 'Router',
        catalogKey: 'ctype::FlowstepVariant/cname::ExclusiveGateway',
        notes: 'Use single "=" in Camel Simple conditions (e.g. ${header.region} = \'EU\'); exactly one default route is required.',
      },
    ],
    evaluated: [
      {
        artifact: 'Router (ExclusiveGateway)',
        catalogKey: 'ctype::FlowstepVariant/cname::ExclusiveGateway',
        suitable: true,
        suitability: 'suitable',
        reason: 'Standard BPMN gateway for conditional branching.',
        limitations: ['Camel Simple refuses "==" at deploy; use "=".'],
      },
    ],
    groovy: {
      justified: false,
      reason: 'Router evaluates XPath and Camel Simple conditions natively.',
    },
    knowledgeIds: ['cpi.routing.router-and-filter'],
  },
  {
    capability: 'external-odata-or-http-call',
    match: (q) => /\bodata\b|\brequest[- ]?reply\b|\bhttp\b|\brest\b|\bsoap\b|\bcall\b|\blookup\b/i.test(q),
    summary: 'Use Request Reply (ExternalCall) for synchronous HTTP/OData/SOAP/JDBC calls, Content Enricher for OData/SOAP enrichment, or Send for one-way SFTP/JMS/AMQP/Mail.',
    steps: [
      {
        role: 'Synchronous external call',
        artifact: 'Request Reply',
        catalogKey: 'ctype::FlowstepVariant/cname::ExternalCall',
        notes: 'Connect to OData V2/V4, HTTP, SOAP 1.x, RFC, or JDBC receiver adapter.',
      },
    ],
    evaluated: [
      {
        artifact: 'Request Reply',
        catalogKey: 'ctype::FlowstepVariant/cname::ExternalCall',
        suitable: true,
        suitability: 'suitable',
        reason: 'Required for synchronous request-response adapters (HTTP, OData V2/V4, SOAP 1.x, JDBC, RFC).',
        limitations: ['Refused for one-way adapters (SFTP, FTP, JMS, AMQP, Mail) — use Send for those.'],
      },
      {
        artifact: 'Send',
        catalogKey: 'ctype::FlowstepVariant/cname::Send',
        suitable: false,
        suitability: 'conditional',
        reason: 'Only supports AS2, AMQP, FTP, JMS, Mail, and SFTP.',
        limitations: ['Refused at model check for HTTP, OData, SOAP, JDBC, and REST adapters.'],
      },
    ],
    groovy: {
      justified: false,
      reason: 'Always use native CPI receiver adapters via Request Reply, Content Enricher, or Send rather than opening raw HTTPUrlConnection sockets in Groovy.',
    },
    knowledgeIds: ['cpi.adapters.step-compatibility', 'cpi.adapters.odata', 'cpi.adapters.http-and-https'],
  },
  {
    capability: 'exception-handling',
    match: (q) => /\bexception\b|\berror\b|\bfail\b|\bcatch\b|\bfault\b/i.test(q),
    summary: 'Use an Exception Subprocess with Error End (to fail MPL) or End Message (to return an HTTP 200 structured error reply).',
    steps: [
      {
        role: 'Catch process exceptions',
        artifact: 'Exception Subprocess',
        catalogKey: 'ctype::FlowstepVariant/cname::ErrorEventSubProcessTemplate',
        notes: 'Choose end: "error" for FAILED MPL or end: "message" for custom synchronous reply.',
      },
    ],
    evaluated: [
      {
        artifact: 'Exception Subprocess',
        catalogKey: 'ctype::FlowstepVariant/cname::ErrorEventSubProcessTemplate',
        suitable: true,
        suitability: 'suitable',
        reason: 'Native BPMN error-handling container for process-level exceptions.',
        limitations: ['At most one Exception Subprocess per process; MessageEndEvent marks MPL COMPLETED.'],
      },
    ],
    groovy: {
      justified: false,
      reason: 'Exception Subprocess + Content Modifier handles error catching and reply construction natively; use Groovy only if custom MPL attachments or complex error parsing is required.',
    },
    knowledgeIds: ['cpi.errors.exception-subprocess', 'cpi.errors.retry-and-dlq'],
  },
  {
    capability: 'local-subprocess-or-loop',
    match: (q) => /\blocal\b|\bsub[- ]?process\b|\breusable\b|\bloop\b|\bpaginat/i.test(q),
    summary: 'Use a Local Integration Process invoked via Process Call or Looping Process Call.',
    steps: [
      {
        role: 'Modularize subflow',
        artifact: 'Local Integration Process',
        catalogKey: 'ctype::FlowElementVariant/cname::LocalIntegrationProcess',
        notes: 'Invoked via Process Call or Looping Process Call (quote values in Simple loop conditions, e.g. ${property.i} < \'3\').',
      },
    ],
    evaluated: [
      {
        artifact: 'Local Integration Process + Process Call / Looping Process Call',
        catalogKey: 'ctype::FlowstepVariant/cname::NonLoopingProcess',
        suitable: true,
        suitability: 'suitable',
        reason: 'Native BPMN modularization and bounded iteration.',
        limitations: ['Looping Process Call evaluates condition after each round and requires quoted comparison values in Simple.'],
      },
    ],
    groovy: {
      justified: false,
      reason: 'Local Integration Process + Looping Process Call natively expresses reusable subflows and pagination loops.',
    },
    knowledgeIds: ['cpi.processes.local-integration-process'],
  },
  {
    capability: 'headers-properties-body-modification',
    match: (q) => /\bheader\b|\bpropert(y|ies)\b|\bcontent modifier\b|\bwrap\b|\bset body\b/i.test(q),
    summary: 'Use Content Modifier (Enricher) to set/delete headers, exchange properties, and wrap or replace message body.',
    steps: [
      {
        role: 'Modify headers, properties, or body',
        artifact: 'Content Modifier',
        catalogKey: 'ctype::FlowstepVariant/cname::Enricher',
        notes: 'Supports constant, Camel Simple expression, XPath, header, and property sources.',
      },
    ],
    evaluated: [
      {
        artifact: 'Content Modifier',
        catalogKey: 'ctype::FlowstepVariant/cname::Enricher',
        suitable: true,
        suitability: 'suitable',
        reason: 'Zero-code native step for header/property/body manipulation.',
        limitations: ['Header/property names cannot start with a digit.'],
      },
    ],
    groovy: {
      justified: false,
      reason: 'Content Modifier handles static, Simple expression, XPath, and header/property assignments natively.',
    },
    knowledgeIds: ['cpi.headers-properties.content-modifier'],
  },
  {
    capability: 'complex-custom-logic-or-json-to-json',
    match: (q, inp) =>
      (inp.inputFormat === 'json' && inp.outputFormat === 'json') ||
      /\bjson\s+to\s+json\b|\bhmac\b|\bjwt\b|\bcustom\s+attachment\b|\bmessagelog\b/i.test(q) ||
      (/\bgroovy\b/i.test(q) && !/\b(without|avoid|no|instead\s+of)\s+(?:custom\s+)?groovy\b/i.test(q)),
    summary: 'Custom Groovy Script (v2 / Groovy 4) is justified when native converters/XSLT/Content Modifier cannot express arbitrary JSON-to-JSON restructuring, custom cryptographic signing (HMAC/JWT), or MPL attachments.',
    steps: [
      {
        role: 'Execute justified custom script',
        artifact: 'Groovy Script',
        catalogKey: 'ctype::FlowstepVariant/cname::GroovyScript',
        notes: 'Place script under script/v2/<name>.groovy for Groovy 4 (step 2.x), import com.sap.it.script.v2.api.Message and groovy.xml.* if XML is needed.',
      },
    ],
    evaluated: [
      {
        artifact: 'JSON to XML + XSLT + XML to JSON',
        catalogKey: 'ctype::FlowstepVariant/cname::XmlToJsonConverter',
        suitable: false,
        suitability: 'conditional',
        reason: 'XML to JSON Converter collapses single-element arrays into objects and loses JSON types (numbers/booleans become strings without schema hints).',
        limitations: ['Three-step round-trip can distort JSON arrays and primitive types.'],
      },
      {
        artifact: 'Content Modifier / XSLT Mapping',
        catalogKey: 'ctype::FlowstepVariant/cname::XSLTMapping',
        suitable: false,
        suitability: 'unsuitable',
        reason: 'XSLT operates on XML, not native JSON structures or custom HMAC/JWT cryptography.',
        limitations: [],
      },
    ],
    groovy: {
      justified: true,
      reason: 'Native XML-centric steps cannot reliably perform lossless JSON-to-JSON structural transformation or custom cryptographic algorithms (HMAC/JWT) / MPL attachments.',
      recommendedRuntime: 'v2 (Groovy 4)',
      constraints: [
        'Store under script/v2/<name>.groovy for GroovyScript 2.x.',
        'Import com.sap.it.script.v2.api.Message (and groovy.xml.* for XML, never org.apache.groovy.xml.*).',
        'Test locally/on dev tenant with script_run before pushing.',
      ],
    },
    knowledgeIds: ['cpi.scripting.groovy-and-javascript'],
  },
];

export function recommendPattern(index: KnowledgeIndex, input: RecommendInput): PatternRecommendation {
  const q = input.task.trim();
  const matched = RULES.filter((r) => r.match(q, input));

  // If no specific rule matched, fall back to a safe native-first baseline + keyword search
  if (!matched.length) {
    const relevantKnowledge = index.search({ query: q, includeExamples: false, maxEntries: 2 });
    return {
      task: input.task,
      matchedCapabilities: ['general-integration'],
      recommendedPattern: {
        summary: 'Start with native CPI steps (Content Modifier, Converters, Router, Request Reply/Send) before considering Groovy.',
        steps: [
          {
            role: 'Inspect and prepare message',
            artifact: 'Content Modifier',
            catalogKey: 'ctype::FlowstepVariant/cname::Enricher',
            notes: 'Use native Content Modifier for headers, properties, and body templates.',
          },
        ],
      },
      evaluatedNativeOptions: [
        {
          artifact: 'Content Modifier',
          catalogKey: 'ctype::FlowstepVariant/cname::Enricher',
          suitable: true,
          suitability: 'suitable',
          reason: 'Baseline native step for message preparation.',
          limitations: [],
        },
      ],
      groovyDecision: {
        justified: false,
        reason: 'No requirement in the task description justifies bypassing native CPI artifacts; clarify format/logic if custom Groovy is needed.',
      },
      relevantKnowledge,
    };
  }

  // Prefer native rules over Groovy fallback unless a specific Groovy-justified rule matched exclusively
  const nativeMatched = matched.filter((r) => !r.groovy.justified);
  const primary = nativeMatched[0] ?? matched[0]!;
  const allSteps = matched.flatMap((r) => r.steps);
  const seenStepKeys = new Set<string>();
  const uniqueSteps = allSteps.filter((s) => {
    const k = `${s.artifact}:${s.role}`;
    if (seenStepKeys.has(k)) return false;
    seenStepKeys.add(k);
    return true;
  });

  const knowledgeIds = [...new Set(matched.flatMap((r) => r.knowledgeIds))].slice(0, 3);
  const relevantKnowledge: KnowledgeSlice[] = knowledgeIds
    .map((id) => index.get(id))
    .filter((e): e is NonNullable<typeof e> => !!e)
    .map((e) => toKnowledgeSlice(e, false));

  return {
    task: input.task,
    matchedCapabilities: matched.map((r) => r.capability),
    recommendedPattern: {
      summary: matched.map((r) => r.summary).join(' '),
      steps: uniqueSteps,
    },
    evaluatedNativeOptions: matched.flatMap((r) => r.evaluated),
    groovyDecision: primary.groovy,
    relevantKnowledge,
  };
}
