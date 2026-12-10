/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { setCachedSessionId } from '../../../../../helper';
import { PropagatorType } from '../../../../../types';
import { XMLHttpRequestMock } from '../../../__tests__/__utils__/XMLHttpRequestMock';
import { firstPartyHostsRegexMapBuilder } from '../../../distributedTracing/firstPartyHosts';
import { BAGGAGE_HEADER_KEY } from '../../../distributedTracing/headers';
import { DATADOG_BAGGAGE_HEADER } from '../../../headers';
import { ResourceReporter } from '../../common/ResourceReporter';
import type { RequestProxyOptions } from '../../interfaces/RequestProxy';
import { XHRProxy } from '../XHRProxy';

jest.mock('../../../../../../InternalLog');

describe('XHRProxy baggage interoperability', () => {
    let xhrType: typeof XMLHttpRequestMock;
    let xhrProxy: XHRProxy;
    let options: RequestProxyOptions;
    let sentHeaders: Map<string, string>[];

    beforeEach(() => {
        sentHeaders = [];
        class TransportXhr extends XMLHttpRequestMock {
            open(method: string, url: string) {
                this.requestHeaders.clear();
                super.open(method, url);
            }

            send() {
                // Snapshot at the transport boundary: later writes cannot
                // change the headers that were actually sent.
                sentHeaders.push(new Map(this.requestHeaders));
                super.send();
            }
        }
        xhrType = TransportXhr;
        xhrProxy = new XHRProxy({
            xhrType: (xhrType as unknown) as typeof XMLHttpRequest,
            resourceReporter: new ResourceReporter([])
        });
        options = {
            tracingSamplingRate: 100,
            firstPartyHostsRegexMap: firstPartyHostsRegexMapBuilder([
                {
                    match: 'example.com',
                    propagatorTypes: [PropagatorType.DATADOG]
                }
            ])
        };
        setCachedSessionId('test-session');
    });

    afterEach(() => {
        xhrProxy.onTrackingStop();
        setCachedSessionId(undefined as any);
    });

    const installSendWrapper = (headers: [string, string][]) => {
        const previousSend = xhrType.prototype.send;
        xhrType.prototype.send = function send() {
            headers.forEach(([header, value]) => {
                this.setRequestHeader(header, value);
            });
            return previousSend.call(this);
        };
    };

    describe.each(['before', 'after'] as const)(
        'other instrumentation installed %s Datadog',
        order => {
            it('sends application, Datadog and other instrumentation baggage', () => {
                const installOtherInstrumentation = () =>
                    installSendWrapper([
                        ['other-trace', 'test-trace'],
                        ['baggage', 'test-environment=test,test-release=1.0']
                    ]);
                if (order === 'before') {
                    installOtherInstrumentation();
                }
                xhrProxy.onTrackingStart(options);
                if (order === 'after') {
                    installOtherInstrumentation();
                }

                const xhr = new xhrType();
                xhr.open('POST', 'https://example.com/resource');
                xhr.setRequestHeader('baggage', 'app=value');
                xhr.send();

                expect(sentHeaders).toHaveLength(1);
                expect(sentHeaders[0].get('other-trace')).toBe('test-trace');
                expect(
                    sentHeaders[0].get(BAGGAGE_HEADER_KEY)?.split(',').sort()
                ).toEqual([
                    'app=value',
                    'session.id=test-session',
                    'test-environment=test',
                    'test-release=1.0'
                ]);
                expect(sentHeaders[0].has(DATADOG_BAGGAGE_HEADER)).toBe(false);
            });

            it.each([
                [
                    'first=one;prop=yes,second=two',
                    'first=one;prop=yes,second=two'
                ],
                [
                    'user.id=test%2Cuser,second=two',
                    'user.id=test%2Cuser,second=two'
                ],
                [
                    'client=mobile,user.id=100%25',
                    'client=mobile,user.id=100%25'
                ],
                [
                    'app=value,user.id=literal%2520value',
                    'app=value,user.id=literal%2520value'
                ],
                [
                    'client=mobile;note=100%25,second=two',
                    'client=mobile;note=100%25,second=two'
                ],
                [
                    'tenant=old,tenant=new,tenant=old',
                    'tenant=old,tenant=new,tenant=old'
                ],
                [
                    ' first=one;prop=meta%2Cdata , , second=two ',
                    'first=one;prop=meta%2Cdata,second=two'
                ]
            ])(
                'preserves distinct baggage members in %s',
                (value, expected) => {
                    if (order === 'before') {
                        installSendWrapper([['baggage', value]]);
                    }
                    xhrProxy.onTrackingStart(options);
                    if (order === 'after') {
                        installSendWrapper([['baggage', value]]);
                    }

                    const xhr = new xhrType();
                    xhr.open('GET', 'https://example.com/resource');
                    xhr.send();

                    expect(sentHeaders[0].get(BAGGAGE_HEADER_KEY)).toBe(
                        order === 'before'
                            ? `session.id=test-session,${expected}`
                            : `${expected},session.id=test-session`
                    );
                }
            );

            it('preserves member order across repeated header writes', () => {
                const headers: [string, string][] = [
                    ['BaGgAgE', 'tenant=old'],
                    ['baggage', 'tenant=new'],
                    ['BAGGAGE', 'tenant=old']
                ];
                if (order === 'before') {
                    installSendWrapper(headers);
                }
                xhrProxy.onTrackingStart(options);
                if (order === 'after') {
                    installSendWrapper(headers);
                }

                const xhr = new xhrType();
                xhr.open('GET', 'https://example.com/resource');
                xhr.setRequestHeader('baggage', 'app=value');
                xhr.setRequestHeader('BAGGAGE', 'app=value');
                xhr.send();

                expect(sentHeaders[0].get(BAGGAGE_HEADER_KEY)).toBe(
                    order === 'before'
                        ? 'app=value,app=value,session.id=test-session,tenant=old,tenant=new,tenant=old'
                        : 'app=value,app=value,tenant=old,tenant=new,tenant=old,session.id=test-session'
                );
            });
        }
    );

    it('sends encoded late baggage without a global Buffer', () => {
        installSendWrapper([['baggage', 'client=mobile;note=hello%20world']]);
        xhrProxy.onTrackingStart(options);
        const xhr = new xhrType();
        xhr.open('GET', 'https://example.com/resource');

        const originalBuffer = global.Buffer;
        try {
            global.Buffer = undefined as any;
            xhr.send();
        } finally {
            global.Buffer = originalBuffer;
        }

        expect(sentHeaders).toHaveLength(1);
        expect(sentHeaders[0].get(BAGGAGE_HEADER_KEY)).toBe(
            'session.id=test-session,client=mobile;note=hello%20world'
        );
    });

    it('preserves commas in SDK-generated values when merging late members', () => {
        setCachedSessionId('test,session');
        installSendWrapper([['baggage', 'first=one;prop=yes,second=two']]);
        xhrProxy.onTrackingStart(options);
        const xhr = new xhrType();
        xhr.open('GET', 'https://example.com/resource');
        xhr.send();

        expect(sentHeaders[0].get(BAGGAGE_HEADER_KEY)).toBe(
            'session.id=test%2Csession,first=one;prop=yes,second=two'
        );
    });

    it.each(['no first-party hosts', 'no cached session'])(
        'sends late baggage when the initial flush is empty: %s',
        scenario => {
            if (scenario === 'no first-party hosts') {
                options.firstPartyHostsRegexMap = firstPartyHostsRegexMapBuilder(
                    []
                );
            } else {
                setCachedSessionId(undefined as any);
                options.tracingSamplingRate = 0;
            }
            installSendWrapper([['baggage', 'other=value']]);
            xhrProxy.onTrackingStart(options);

            const xhr = new xhrType();
            xhr.open('GET', 'https://example.com/resource');
            xhr.send();

            expect(sentHeaders[0].get(BAGGAGE_HEADER_KEY)).toBe('other=value');
        }
    );

    it('merges repeated late writes with case-insensitive header names', () => {
        installSendWrapper([
            ['BaGgAgE', 'first=one'],
            ['baggage', 'second=two;prop=yes'],
            ['BAGGAGE', 'first=one']
        ]);
        xhrProxy.onTrackingStart(options);

        const xhr = new xhrType();
        xhr.open('GET', 'https://example.com/resource');
        xhr.setRequestHeader('baggage', 'app=value');
        xhr.send();

        expect(sentHeaders[0].get(BAGGAGE_HEADER_KEY)).toBe(
            'app=value,session.id=test-session,first=one,second=two;prop=yes,first=one'
        );
        expect(sentHeaders[0].has('BaGgAgE')).toBe(false);
        expect(sentHeaders[0].has('BAGGAGE')).toBe(false);
    });

    it('does not send an empty header for invalid late baggage', () => {
        options.firstPartyHostsRegexMap = firstPartyHostsRegexMapBuilder([]);
        installSendWrapper([['baggage', 'invalid-entry']]);
        xhrProxy.onTrackingStart(options);

        const xhr = new xhrType();
        xhr.open('GET', 'https://example.com/resource');

        expect(() => xhr.send()).not.toThrow();
        expect(sentHeaders).toHaveLength(1);
        expect(sentHeaders[0].has(BAGGAGE_HEADER_KEY)).toBe(false);
    });

    it('preserves identical late header writes and their repeated members', () => {
        const baggage = 'tenant=old,tenant=new,tenant=old';
        installSendWrapper([
            ['baggage', baggage],
            ['BAGGAGE', baggage]
        ]);
        xhrProxy.onTrackingStart(options);

        const xhr = new xhrType();
        xhr.open('GET', 'https://example.com/resource');
        xhr.send();

        expect(sentHeaders[0].get(BAGGAGE_HEADER_KEY)).toBe(
            `session.id=test-session,${baggage},${baggage}`
        );
    });

    it('resets baggage buffering and entries when an XHR is reopened', () => {
        installSendWrapper([['baggage', 'other=value']]);
        xhrProxy.onTrackingStart(options);

        const xhr = new xhrType();
        xhr.open('GET', 'https://example.com/first');
        xhr.setRequestHeader('baggage', 'first=request');
        xhr.send();

        setCachedSessionId('second-session');
        xhr.open('GET', 'https://example.com/second');
        xhr.setRequestHeader('baggage', 'second=request');
        expect(xhr.requestHeaders.has(BAGGAGE_HEADER_KEY)).toBe(false);
        xhr.send();

        expect(sentHeaders).toHaveLength(2);
        expect(sentHeaders[1].get(BAGGAGE_HEADER_KEY)).toBe(
            'second=request,session.id=second-session,other=value'
        );
    });
});
