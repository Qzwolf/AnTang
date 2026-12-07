local previous = redis.call('HGET', KEYS[1], 'status')
if previous == 'completed' or previous == 'failed' then
    return 0
end
redis.call('HSET', KEYS[1], 'status', ARGV[1], 'phase', ARGV[2])
redis.call('EXPIRE', KEYS[1], ARGV[3])
return 1
